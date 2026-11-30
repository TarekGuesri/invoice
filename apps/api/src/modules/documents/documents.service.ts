import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Document as DocumentRecord } from '@repo/db'
import type {
	Document,
	DocumentDetailResponse,
	DocumentListResponse,
	ListDocumentsQuery,
	UploadFile,
	UploadIntentResult,
	UploadIntentsResponse,
} from '@repo/shared'
import { Queue } from 'bullmq'
import { randomUUID } from 'node:crypto'

import { ApiException } from '../../common/errors/api-exception'
import type { ApiEnv } from '../../config/env'
import type { AuthUser } from '../auth/auth.types'
import {
	EXTRACTION_QUEUE,
	EXTRACT_DOCUMENT_JOB,
} from '../extraction/extraction.constants'
import type { ExtractDocumentJobData } from '../extraction/extraction.constants'
import { PrismaService } from '../prisma/prisma.service'
import { QuotaService, utcDay } from '../quota/quota.service'
import { StorageService } from '../storage/storage.service'
import { planUploads } from './upload-plan'

/** Long enough for a slow connection to send 10 MB. */
const UPLOAD_URL_TTL_SECONDS = 15 * 60
const PREVIEW_URL_TTL_SECONDS = 5 * 60

@Injectable()
export class DocumentsService {
	private readonly logger = new Logger(DocumentsService.name)
	private readonly maxBytes: number

	constructor(
		private readonly prisma: PrismaService,
		private readonly storage: StorageService,
		private readonly quota: QuotaService,
		@InjectQueue(EXTRACTION_QUEUE)
		private readonly queue: Queue<ExtractDocumentJobData>,
		config: ConfigService<ApiEnv, true>
	) {
		this.maxBytes =
			config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024
	}

	/**
	 * Creates a document per new file and returns where to upload it. Known
	 * files come back as duplicates (F12), so they're never processed twice.
	 */
	async createUploadIntents(
		user: AuthUser,
		files: UploadFile[]
	): Promise<UploadIntentsResponse> {
		const day = utcDay()
		const limit = this.quota.limitFor(user.role)

		const { plans, created, used } = await this.prisma.$transaction(
			async (tx) => {
				const counted = await this.quota.lockCounter(tx, user.id, day)
				const existing = await tx.document.findMany({
					where: {
						userId: user.id,
						sha256: { in: files.map((file) => file.sha256) },
					},
				})
				const planned = planUploads(files, existing, {
					used: counted,
					limit,
					maxBytes: this.maxBytes,
				})

				const created = await tx.document.createManyAndReturn({
					data: planned.plans.flatMap((plan) =>
						plan.kind === 'create'
							? [
									{
										userId: user.id,
										originalName: plan.file.filename,
										mimeType: plan.file.mimeType,
										sizeBytes: plan.file.size,
										sha256: plan.file.sha256,
										storageKey: `users/${user.id}/${randomUUID()}`,
									},
								]
							: []
					),
				})
				if (planned.used !== counted) {
					await this.quota.setCount(tx, user.id, day, planned.used)
				}

				return { ...planned, created }
			},
			// Neon can take a few hundred ms per round trip after a cold start.
			{ timeout: 15_000 }
		)

		const bySha = new Map(created.map((doc) => [doc.sha256, doc]))
		const results = await Promise.all(
			plans.map(async (plan): Promise<UploadIntentResult> => {
				switch (plan.kind) {
					case 'create':
						return this.uploadResult(bySha.get(plan.file.sha256)!)
					case 'resume':
						return this.uploadResult(plan.document)
					case 'duplicate':
						return {
							status: 'duplicate',
							document: toDocumentDto(plan.document),
						}
					case 'duplicate-in-request': {
						const document = bySha.get(plan.sha256)!
						return {
							status: 'duplicate',
							document: toDocumentDto(document),
						}
					}
					case 'rejected':
						return {
							status: 'rejected',
							reason: plan.reason,
							message: plan.message,
						}
				}
			})
		)

		return { results, usage: { day, uploads: used, limit } }
	}

	/**
	 * Checks the file reached storage, then queues it for extraction.
	 * Idempotent: confirming an already confirmed document returns it as is.
	 */
	async confirmUpload(user: AuthUser, id: string): Promise<Document> {
		const document = await this.findOwned(user.id, id)
		if (document.status !== 'UPLOADED') return toDocumentDto(document)

		const stored = await this.storage.head(document.storageKey)
		if (!stored) {
			throw uploadIncomplete(
				"The file hasn't reached storage yet. Upload it, then confirm."
			)
		}
		if (stored.size !== document.sizeBytes) {
			await this.storage.delete(document.storageKey)
			throw uploadIncomplete(
				"The uploaded file doesn't match the one announced. Upload it again."
			)
		}

		// Compare-and-set, so concurrent confirms enqueue once.
		const { count } = await this.prisma.document.updateMany({
			where: { id, status: 'UPLOADED' },
			data: { status: 'QUEUED' },
		})
		if (count === 1) await this.enqueue(id)

		return toDocumentDto(await this.findOwned(user.id, id))
	}

	/**
	 * Newest first. Documents whose upload never completed are left out
	 * unless asked for: dropping the same file again resumes them.
	 */
	async list(
		user: AuthUser,
		{ cursor, limit, status }: ListDocumentsQuery
	): Promise<DocumentListResponse> {
		const documents = await this.prisma.document.findMany({
			where: {
				userId: user.id,
				status: status ?? { not: 'UPLOADED' },
			},
			orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
			take: limit + 1,
			...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
		})

		const page = documents.slice(0, limit)
		return {
			documents: page.map(toDocumentDto),
			nextCursor:
				documents.length > limit ? (page.at(-1)?.id ?? null) : null,
		}
	}

	async get(user: AuthUser, id: string): Promise<DocumentDetailResponse> {
		const document = await this.findOwned(user.id, id)
		const previewUrl =
			document.status === 'UPLOADED'
				? null
				: await this.storage.presignGet(
						document.storageKey,
						document.originalName,
						PREVIEW_URL_TTL_SECONDS
					)

		return { document: toDocumentDto(document), previewUrl }
	}

	/** Scoped by owner: another user's document is reported as missing. */
	private async findOwned(userId: string, id: string) {
		const document = await this.prisma.document.findFirst({
			where: { id, userId },
		})
		if (!document) {
			throw new ApiException(
				HttpStatus.NOT_FOUND,
				'NOT_FOUND',
				'Document not found'
			)
		}
		return document
	}

	private async uploadResult(
		document: DocumentRecord
	): Promise<UploadIntentResult> {
		const upload = await this.storage.presignPut(
			document.storageKey,
			document.mimeType,
			UPLOAD_URL_TTL_SECONDS
		)
		return {
			status: 'upload',
			document: toDocumentDto(document),
			upload: {
				url: upload.url,
				method: 'PUT',
				headers: upload.headers,
				expiresAt: upload.expiresAt.toISOString(),
			},
		}
	}

	/** The job id is the document id, so a document is never queued twice. */
	private async enqueue(documentId: string) {
		try {
			await this.queue.add(
				EXTRACT_DOCUMENT_JOB,
				{ documentId },
				{ jobId: documentId }
			)
		} catch (error) {
			this.logger.error(`Couldn't queue document ${documentId}`)
			// Let the user confirm again instead of leaving it stuck.
			await this.prisma.document.updateMany({
				where: { id: documentId, status: 'QUEUED' },
				data: { status: 'UPLOADED' },
			})
			throw error
		}
	}
}

export function toDocumentDto(document: DocumentRecord): Document {
	return {
		id: document.id,
		originalName: document.originalName,
		mimeType: document.mimeType,
		sizeBytes: document.sizeBytes,
		status: document.status,
		failureReason: document.failureReason,
		createdAt: document.createdAt.toISOString(),
		updatedAt: document.updatedAt.toISOString(),
	}
}

function uploadIncomplete(message: string) {
	return new ApiException(HttpStatus.CONFLICT, 'UPLOAD_INCOMPLETE', message)
}
