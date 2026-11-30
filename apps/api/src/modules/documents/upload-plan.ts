import { ACCEPTED_MIME_TYPES } from '@repo/shared'
import type { UploadFile, UploadRejectionReason } from '@repo/shared'

/** The parts of an existing document that decide what happens to a file. */
export interface KnownDocument {
	sha256: string
	/** Still `UPLOADED` means the earlier upload never completed. */
	status: string
}

export type UploadPlan<D extends KnownDocument> =
	| { kind: 'create'; file: UploadFile }
	/** An earlier intent for this file never finished: upload it again. */
	| { kind: 'resume'; document: D }
	| { kind: 'duplicate'; document: D }
	/** Same bytes as an earlier file in this request. */
	| { kind: 'duplicate-in-request'; sha256: string }
	| { kind: 'rejected'; reason: UploadRejectionReason; message: string }

interface PlanOptions {
	/** Uploads already counted today. */
	used: number
	limit: number
	maxBytes: number
}

/**
 * Decides, file by file and in order, whether to create a document, reuse
 * an existing one, or reject the file. Only `create` spends quota.
 */
export function planUploads<D extends KnownDocument>(
	files: UploadFile[],
	existing: D[],
	{ used, limit, maxBytes }: PlanOptions
): { plans: UploadPlan<D>[]; used: number } {
	const known = new Map(existing.map((doc) => [doc.sha256, doc]))
	const seen = new Set<string>()
	const maxMb = Math.floor(maxBytes / 1024 / 1024)

	const plans = files.map((file): UploadPlan<D> => {
		if (!isAcceptedType(file.mimeType)) {
			return {
				kind: 'rejected',
				reason: 'UNSUPPORTED_TYPE',
				message: 'Only PDF, JPEG, PNG and WebP files are supported',
			}
		}
		if (file.size > maxBytes) {
			return {
				kind: 'rejected',
				reason: 'TOO_LARGE',
				message: `Files can be at most ${maxMb} MB`,
			}
		}
		if (seen.has(file.sha256)) {
			return { kind: 'duplicate-in-request', sha256: file.sha256 }
		}
		seen.add(file.sha256)

		const document = known.get(file.sha256)
		if (document) {
			return document.status === 'UPLOADED'
				? { kind: 'resume', document }
				: { kind: 'duplicate', document }
		}
		if (used >= limit) {
			return {
				kind: 'rejected',
				reason: 'QUOTA_EXCEEDED',
				message: `Daily limit of ${limit} uploads reached. It resets at midnight UTC.`,
			}
		}
		used += 1
		return { kind: 'create', file }
	})

	return { plans, used }
}

function isAcceptedType(mimeType: string) {
	return (ACCEPTED_MIME_TYPES as readonly string[]).includes(mimeType)
}
