import { z } from 'zod'

export const DocumentStatusSchema = z.enum([
	'UPLOADED',
	'QUEUED',
	'PROCESSING',
	'RATE_LIMITED',
	'NEEDS_REVIEW',
	'DONE',
	'FAILED',
])

/** File types the extraction model reads. The worker re-checks magic bytes. */
export const ACCEPTED_MIME_TYPES = [
	'application/pdf',
	'image/jpeg',
	'image/png',
	'image/webp',
] as const

/** Caps one upload-intents request; the UI sends bigger drops in batches. */
export const MAX_FILES_PER_REQUEST = 20

export const Sha256Schema = z
	.string()
	.regex(/^[a-f0-9]{64}$/, 'Use a lowercase hex SHA-256 digest')

/**
 * Type and size are not validated here: the API answers them per file
 * (`rejected`), so one bad file doesn't fail the whole drop.
 */
export const UploadFileSchema = z.object({
	filename: z.string().trim().min(1).max(255),
	mimeType: z.string().max(255),
	size: z.number().int().positive(),
	sha256: Sha256Schema,
})

export const UploadIntentsRequestSchema = z.object({
	files: z.array(UploadFileSchema).min(1).max(MAX_FILES_PER_REQUEST),
})

export const DocumentSchema = z.object({
	id: z.string(),
	originalName: z.string(),
	mimeType: z.string(),
	sizeBytes: z.number().int(),
	status: DocumentStatusSchema,
	failureReason: z.string().nullable(),
	createdAt: z.iso.datetime(),
	updatedAt: z.iso.datetime(),
})

/** A presigned request the browser sends straight to object storage. */
export const UploadTargetSchema = z.object({
	url: z.url(),
	method: z.literal('PUT'),
	/** Signed headers; the upload must send them unchanged. */
	headers: z.record(z.string(), z.string()),
	expiresAt: z.iso.datetime(),
})

export const UploadRejectionReasonSchema = z.enum([
	'UNSUPPORTED_TYPE',
	'TOO_LARGE',
	'QUOTA_EXCEEDED',
])

export const UsageSchema = z.object({
	/** The UTC day the counter covers, `YYYY-MM-DD`. */
	day: z.iso.date(),
	uploads: z.number().int().nonnegative(),
	limit: z.number().int().nonnegative(),
})

/** One result per requested file, in request order. */
export const UploadIntentResultSchema = z.discriminatedUnion('status', [
	/** Upload the file to `upload`, then confirm it. */
	z.object({
		status: z.literal('upload'),
		document: DocumentSchema,
		upload: UploadTargetSchema,
	}),
	/** The same file was uploaded before; nothing to send. */
	z.object({
		status: z.literal('duplicate'),
		document: DocumentSchema,
	}),
	z.object({
		status: z.literal('rejected'),
		reason: UploadRejectionReasonSchema,
		message: z.string(),
	}),
])

export const UploadIntentsResponseSchema = z.object({
	results: z.array(UploadIntentResultSchema),
	usage: UsageSchema,
})

export const DocumentResponseSchema = z.object({
	document: DocumentSchema,
})

export const DocumentDetailResponseSchema = z.object({
	document: DocumentSchema,
	/** Short-lived presigned GET URL; null until the file is uploaded. */
	previewUrl: z.url().nullable(),
})

export const DOCUMENTS_PAGE_SIZE = 25

export const ListDocumentsQuerySchema = z.object({
	cursor: z.string().min(1).optional(),
	limit: z.coerce.number().int().min(1).max(100).default(DOCUMENTS_PAGE_SIZE),
	status: DocumentStatusSchema.optional(),
})

export const DocumentListResponseSchema = z.object({
	documents: z.array(DocumentSchema),
	/** Pass back as `cursor` for the next page; null on the last page. */
	nextCursor: z.string().nullable(),
})

export type DocumentStatus = z.infer<typeof DocumentStatusSchema>
export type AcceptedMimeType = (typeof ACCEPTED_MIME_TYPES)[number]
export type UploadFile = z.infer<typeof UploadFileSchema>
export type UploadIntentsRequest = z.infer<typeof UploadIntentsRequestSchema>
export type Document = z.infer<typeof DocumentSchema>
export type UploadTarget = z.infer<typeof UploadTargetSchema>
export type UploadRejectionReason = z.infer<typeof UploadRejectionReasonSchema>
export type Usage = z.infer<typeof UsageSchema>
export type UploadIntentResult = z.infer<typeof UploadIntentResultSchema>
export type UploadIntentsResponse = z.infer<typeof UploadIntentsResponseSchema>
export type DocumentResponse = z.infer<typeof DocumentResponseSchema>
export type DocumentDetailResponse = z.infer<
	typeof DocumentDetailResponseSchema
>
export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuerySchema>
export type DocumentListResponse = z.infer<typeof DocumentListResponseSchema>
