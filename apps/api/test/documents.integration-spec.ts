import {
	BucketAlreadyOwnedByYou,
	CreateBucketCommand,
	S3Client,
} from '@aws-sdk/client-s3'
import { getQueueToken } from '@nestjs/bullmq'
import type { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
	ApiErrorResponseSchema,
	DocumentDetailResponseSchema,
	DocumentListResponseSchema,
	DocumentResponseSchema,
	MeResponseSchema,
	UploadIntentsResponseSchema,
} from '@repo/shared'
import type { UploadFile, UploadIntentResult } from '@repo/shared'
import type { Queue } from 'bullmq'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import request from 'supertest'
import type { App } from 'supertest/types'

import { AppModule } from '../src/app.module'
import type { ApiEnv } from '../src/config/env'
import { configureApp } from '../src/configure-app'
import { EXTRACTION_QUEUE } from '../src/modules/extraction/extraction.constants'
import { PrismaService } from '../src/modules/prisma/prisma.service'
import { utcDay } from '../src/modules/quota/quota.service'

/** A tiny fake PDF; unique bytes per call, so dedup never interferes. */
function pdf() {
	const bytes = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(32)])
	const file: UploadFile = {
		filename: 'receipt.pdf',
		mimeType: 'application/pdf',
		size: bytes.length,
		sha256: createHash('sha256').update(bytes).digest('hex'),
	}
	return { bytes, file }
}

function cookiesFrom(res: request.Response) {
	const header = res.headers['set-cookie'] as unknown as string[] | undefined
	return (header ?? []).map((cookie) => cookie.slice(0, cookie.indexOf(';')))
}

function asUpload(result: UploadIntentResult | undefined) {
	if (result?.status !== 'upload') {
		throw new Error(`Expected an upload, got ${JSON.stringify(result)}`)
	}
	return result
}

/** Sends the file straight to MinIO, as the browser does. */
async function put(result: UploadIntentResult | undefined, body: Buffer) {
	const { upload } = asUpload(result)
	const res = await fetch(upload.url, {
		method: upload.method,
		headers: upload.headers,
		body,
	})
	expect(res.status).toBe(200)
}

/** Runs against the real Postgres, Redis and MinIO from docker-compose / CI. */
describe('Documents (integration)', () => {
	let app: INestApplication<App>
	let prisma: PrismaService
	let queue: Queue

	const http = () => request(app.getHttpServer())

	async function register() {
		const res = await http()
			.post('/api/v1/auth/register')
			.send({
				email: `docs-${randomUUID()}@example.com`,
				password: 'correct horse battery',
			})
			.expect(201)
		return cookiesFrom(res)
	}

	async function intents(cookies: string[], files: UploadFile[]) {
		const res = await http()
			.post('/api/v1/documents/upload-intents')
			.set('Cookie', cookies)
			.send({ files })
			.expect(200)
		return UploadIntentsResponseSchema.parse(res.body)
	}

	function confirm(cookies: string[], id: string) {
		return http()
			.post(`/api/v1/documents/${id}/confirm-upload`)
			.set('Cookie', cookies)
	}

	/** Announces, uploads and confirms one new file. */
	async function uploadOne(cookies: string[]) {
		const { bytes, file } = pdf()
		const { results } = await intents(cookies, [file])
		await put(results[0], bytes)
		const res = await confirm(cookies, asUpload(results[0]).document.id)
		return DocumentResponseSchema.parse(res.body).document
	}

	beforeAll(async () => {
		const moduleRef = await Test.createTestingModule({
			imports: [AppModule],
		}).compile()

		app = moduleRef.createNestApplication()
		const config = app.get<ConfigService<ApiEnv, true>>(ConfigService)
		configureApp(app, config)
		await app.init()
		prisma = app.get(PrismaService)
		queue = app.get<Queue>(getQueueToken(EXTRACTION_QUEUE))

		// docker-compose creates the bucket; CI's bare MinIO doesn't.
		const s3 = new S3Client({
			endpoint: config.get('S3_ENDPOINT', { infer: true }),
			region: config.get('S3_REGION', { infer: true }),
			forcePathStyle: true,
			credentials: {
				accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }),
				secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', {
					infer: true,
				}),
			},
		})
		await s3
			.send(
				new CreateBucketCommand({
					Bucket: config.get('S3_BUCKET', { infer: true }),
				})
			)
			.catch((error: unknown) => {
				if (!(error instanceof BucketAlreadyOwnedByYou)) throw error
			})
		s3.destroy()
	})

	afterAll(async () => {
		// No worker runs here, so the jobs these tests queued just wait.
		const documents = await prisma.document.findMany({
			where: { user: { email: { startsWith: 'docs-' } } },
			select: { id: true },
		})
		await Promise.all(documents.map(({ id }) => queue.remove(id)))
		await prisma.user.deleteMany({
			where: { email: { startsWith: 'docs-' } },
		})
		await app.close()
	})

	describe('upload flow', () => {
		it('announces, uploads and confirms a file, then queues it', async () => {
			const cookies = await register()
			const { bytes, file } = pdf()

			const { results, usage } = await intents(cookies, [file])
			const { document, upload } = asUpload(results[0])
			expect(document).toMatchObject({
				originalName: 'receipt.pdf',
				status: 'UPLOADED',
			})
			expect(upload.headers).toEqual({
				'Content-Type': 'application/pdf',
			})
			expect(usage).toEqual({ day: utcDay(), uploads: 1, limit: 30 })

			await put(results[0], bytes)
			const res = await confirm(cookies, document.id).expect(200)

			expect(DocumentResponseSchema.parse(res.body).document.status).toBe(
				'QUEUED'
			)
			const job = await queue.getJob(document.id)
			expect(job?.name).toBe('extract-document')
			expect(job?.data).toEqual({ documentId: document.id })
		})

		it('confirms idempotently', async () => {
			const cookies = await register()
			const document = await uploadOne(cookies)

			const res = await confirm(cookies, document.id).expect(200)

			expect(DocumentResponseSchema.parse(res.body).document).toEqual(
				document
			)
		})

		it('refuses to confirm before the file is uploaded', async () => {
			const cookies = await register()
			const { results } = await intents(cookies, [pdf().file])

			const res = await confirm(
				cookies,
				asUpload(results[0]).document.id
			).expect(409)

			expect(ApiErrorResponseSchema.parse(res.body).error.code).toBe(
				'UPLOAD_INCOMPLETE'
			)
		})

		it('rejects an upload whose size differs from the announced one', async () => {
			const cookies = await register()
			const { bytes, file } = pdf()
			const { results } = await intents(cookies, [file])
			await put(results[0], Buffer.concat([bytes, Buffer.from('extra')]))
			const { id } = asUpload(results[0]).document

			await confirm(cookies, id).expect(409)

			// The wrong object was deleted; the document can be re-sent.
			await confirm(cookies, id).expect(409)
			const again = await intents(cookies, [file])
			expect(asUpload(again.results[0]).document.id).toBe(id)
		})

		it('rejects unsupported and oversized files per file', async () => {
			const cookies = await register()
			const { file } = pdf()

			const { results, usage } = await intents(cookies, [
				{ ...file, mimeType: 'text/html' },
				{ ...file, size: 11 * 1024 * 1024 },
			])

			expect(results).toEqual([
				expect.objectContaining({
					status: 'rejected',
					reason: 'UNSUPPORTED_TYPE',
				}),
				expect.objectContaining({
					status: 'rejected',
					reason: 'TOO_LARGE',
				}),
			])
			expect(usage.uploads).toBe(0)
		})

		it('validates the request shape', async () => {
			const cookies = await register()

			const res = await http()
				.post('/api/v1/documents/upload-intents')
				.set('Cookie', cookies)
				.send({ files: [{ ...pdf().file, sha256: 'not-a-hash' }] })
				.expect(400)

			expect(ApiErrorResponseSchema.parse(res.body).error.code).toBe(
				'VALIDATION_FAILED'
			)
		})
	})

	describe('dedup and quota', () => {
		it('returns an uploaded file again as a duplicate, without counting it', async () => {
			const cookies = await register()
			const { bytes, file } = pdf()
			const first = await intents(cookies, [file])
			await put(first.results[0], bytes)
			await confirm(cookies, asUpload(first.results[0]).document.id)

			const { results, usage } = await intents(cookies, [
				{ ...file, filename: 'renamed.pdf' },
			])

			expect(results[0]).toMatchObject({
				status: 'duplicate',
				document: {
					id: asUpload(first.results[0]).document.id,
					originalName: 'receipt.pdf',
				},
			})
			expect(usage.uploads).toBe(1)
		})

		it('resumes an upload that never completed', async () => {
			const cookies = await register()
			const { file } = pdf()
			const first = await intents(cookies, [file])

			const { results, usage } = await intents(cookies, [file])

			expect(asUpload(results[0]).document.id).toBe(
				asUpload(first.results[0]).document.id
			)
			expect(usage.uploads).toBe(1)
		})

		it('rejects files past the daily quota and reports usage on /me', async () => {
			const cookies = await register()
			const me = MeResponseSchema.parse(
				(await http().get('/api/v1/me').set('Cookie', cookies)).body
			)
			await prisma.usageCounter.create({
				data: {
					userId: me.user.id,
					day: new Date(utcDay()),
					uploads: 29,
				},
			})

			const { results, usage } = await intents(cookies, [
				pdf().file,
				pdf().file,
			])

			expect(results.map((result) => result.status)).toEqual([
				'upload',
				'rejected',
			])
			expect(results[1]).toMatchObject({ reason: 'QUOTA_EXCEEDED' })
			expect(usage).toEqual({ day: utcDay(), uploads: 30, limit: 30 })

			const after = await http()
				.get('/api/v1/me')
				.set('Cookie', cookies)
				.expect(200)
			expect(MeResponseSchema.parse(after.body).usage.uploads).toBe(30)
		})

		it("doesn't let concurrent requests exceed the quota", async () => {
			const cookies = await register()
			const me = MeResponseSchema.parse(
				(await http().get('/api/v1/me').set('Cookie', cookies)).body
			)
			await prisma.usageCounter.create({
				data: {
					userId: me.user.id,
					day: new Date(utcDay()),
					uploads: 28,
				},
			})

			const responses = await Promise.all(
				[1, 2, 3, 4].map(() => intents(cookies, [pdf().file]))
			)

			const accepted = responses.filter(
				(res) => res.results[0]?.status === 'upload'
			)
			expect(accepted).toHaveLength(2)
		})
	})

	describe('reading documents', () => {
		it('lists confirmed documents newest first, page by page', async () => {
			const cookies = await register()
			const older = await uploadOne(cookies)
			const newer = await uploadOne(cookies)
			// Announced but never uploaded: left out of the list.
			await intents(cookies, [pdf().file])

			const first = DocumentListResponseSchema.parse(
				(
					await http()
						.get('/api/v1/documents?limit=1')
						.set('Cookie', cookies)
						.expect(200)
				).body
			)
			expect(first.documents.map((doc) => doc.id)).toEqual([newer.id])
			expect(first.nextCursor).toBe(newer.id)

			const second = DocumentListResponseSchema.parse(
				(
					await http()
						.get(
							`/api/v1/documents?limit=1&cursor=${first.nextCursor}`
						)
						.set('Cookie', cookies)
						.expect(200)
				).body
			)
			expect(second.documents.map((doc) => doc.id)).toEqual([older.id])
			expect(second.nextCursor).toBeNull()
		})

		it('returns a preview URL that serves the file', async () => {
			const cookies = await register()
			const { bytes, file } = pdf()
			const { results } = await intents(cookies, [file])
			await put(results[0], bytes)
			const { id } = asUpload(results[0]).document
			await confirm(cookies, id).expect(200)

			const res = await http()
				.get(`/api/v1/documents/${id}`)
				.set('Cookie', cookies)
				.expect(200)

			const { previewUrl } = DocumentDetailResponseSchema.parse(res.body)
			const preview = await fetch(previewUrl!)
			expect(preview.status).toBe(200)
			expect(Buffer.from(await preview.arrayBuffer())).toEqual(bytes)
		})

		it("doesn't let a user read or confirm another user's document", async () => {
			const alice = await register()
			const bob = await register()
			const document = await uploadOne(alice)

			await http()
				.get(`/api/v1/documents/${document.id}`)
				.set('Cookie', bob)
				.expect(404)
			await confirm(bob, document.id).expect(404)

			const list = DocumentListResponseSchema.parse(
				(await http().get('/api/v1/documents').set('Cookie', bob)).body
			)
			expect(list.documents).toEqual([])
		})

		it('requires a session', async () => {
			await http().get('/api/v1/documents').expect(401)
			await http()
				.post('/api/v1/documents/upload-intents')
				.send({ files: [pdf().file] })
				.expect(401)
		})
	})
})
