import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	NotFound,
	PutObjectCommand,
	S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Injectable, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import type { ApiEnv } from '../../config/env'

export interface PresignedPut {
	url: string
	/** Signed headers; the client must send them unchanged. */
	headers: Record<string, string>
	expiresAt: Date
}

export interface StoredObject {
	size: number
	contentType: string | undefined
}

/**
 * S3-compatible object storage (MinIO locally, Cloudflare R2 in production).
 * Files never pass through the API: browsers upload and download them with
 * presigned URLs.
 */
@Injectable()
export class StorageService implements OnModuleDestroy {
	private readonly client: S3Client
	private readonly bucket: string

	constructor(config: ConfigService<ApiEnv, true>) {
		this.bucket = config.get('S3_BUCKET', { infer: true })
		this.client = new S3Client({
			endpoint: config.get('S3_ENDPOINT', { infer: true }),
			region: config.get('S3_REGION', { infer: true }),
			forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
			credentials: {
				accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }),
				secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', {
					infer: true,
				}),
			},
			// The SDK otherwise signs a CRC32 checksum of an empty body into
			// presigned PUTs, which the browser's upload can't match.
			requestChecksumCalculation: 'WHEN_REQUIRED',
			responseChecksumValidation: 'WHEN_REQUIRED',
		})
	}

	async presignPut(
		key: string,
		contentType: string,
		expiresInSeconds: number
	): Promise<PresignedPut> {
		const url = await getSignedUrl(
			this.client,
			new PutObjectCommand({
				Bucket: this.bucket,
				Key: key,
				ContentType: contentType,
			}),
			{ expiresIn: expiresInSeconds }
		)
		return {
			url,
			headers: { 'Content-Type': contentType },
			expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
		}
	}

	/** Shown inline in the browser, under the name the user uploaded. */
	presignGet(key: string, filename: string, expiresInSeconds: number) {
		return getSignedUrl(
			this.client,
			new GetObjectCommand({
				Bucket: this.bucket,
				Key: key,
				ResponseContentDisposition: contentDisposition(filename),
			}),
			{ expiresIn: expiresInSeconds }
		)
	}

	/** Size and type of a stored object, or null when it doesn't exist. */
	async head(key: string): Promise<StoredObject | null> {
		try {
			const res = await this.client.send(
				new HeadObjectCommand({ Bucket: this.bucket, Key: key })
			)
			return {
				size: res.ContentLength ?? 0,
				contentType: res.ContentType,
			}
		} catch (error) {
			if (error instanceof NotFound) return null
			throw error
		}
	}

	/** Idempotent: deleting a missing key succeeds. */
	async delete(key: string) {
		await this.client.send(
			new DeleteObjectCommand({ Bucket: this.bucket, Key: key })
		)
	}

	onModuleDestroy() {
		this.client.destroy()
	}
}

/** RFC 6266 with an ASCII fallback, so non-ASCII names survive. */
function contentDisposition(filename: string) {
	const fallback = filename.replace(/[^\x20-\x7e]|["\\]/g, '_')
	return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}
