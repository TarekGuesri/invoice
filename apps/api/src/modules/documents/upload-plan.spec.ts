import type { UploadFile } from '@repo/shared'

import { planUploads } from './upload-plan'

const MB = 1024 * 1024

function file(n: number, overrides: Partial<UploadFile> = {}): UploadFile {
	return {
		filename: `receipt-${n}.pdf`,
		mimeType: 'application/pdf',
		size: 100_000,
		sha256: n.toString(16).padStart(64, '0'),
		...overrides,
	}
}

const options = { used: 0, limit: 30, maxBytes: 10 * MB }

describe('planUploads', () => {
	it('creates a document per new file and counts them', () => {
		const { plans, used } = planUploads([file(1), file(2)], [], options)

		expect(plans.map((plan) => plan.kind)).toEqual(['create', 'create'])
		expect(used).toBe(2)
	})

	it('rejects unsupported types and oversized files without spending quota', () => {
		const { plans, used } = planUploads(
			[
				file(1, { mimeType: 'text/plain' }),
				file(2, { size: 10 * MB + 1 }),
				file(3, { size: 10 * MB }),
			],
			[],
			options
		)

		expect(plans).toEqual([
			expect.objectContaining({ reason: 'UNSUPPORTED_TYPE' }),
			expect.objectContaining({
				reason: 'TOO_LARGE',
				message: 'Files can be at most 10 MB',
			}),
			expect.objectContaining({ kind: 'create' }),
		])
		expect(used).toBe(1)
	})

	it('accepts files up to the quota, then rejects the rest', () => {
		const { plans, used } = planUploads([file(1), file(2), file(3)], [], {
			...options,
			used: 28,
		})

		expect(plans.map((plan) => plan.kind)).toEqual([
			'create',
			'create',
			'rejected',
		])
		expect(plans[2]).toMatchObject({ reason: 'QUOTA_EXCEEDED' })
		expect(used).toBe(30)
	})

	it('returns known files as duplicates, even when the quota is used up', () => {
		const done = { sha256: file(1).sha256, status: 'DONE' }

		const { plans, used } = planUploads([file(1)], [done], {
			...options,
			used: 30,
		})

		expect(plans).toEqual([{ kind: 'duplicate', document: done }])
		expect(used).toBe(30)
	})

	it('resumes a document whose upload never completed', () => {
		const pending = { sha256: file(1).sha256, status: 'UPLOADED' }

		const { plans, used } = planUploads([file(1)], [pending], options)

		expect(plans).toEqual([{ kind: 'resume', document: pending }])
		expect(used).toBe(0)
	})

	it('counts the same bytes twice in one request only once', () => {
		const { plans, used } = planUploads(
			[file(1), file(1, { filename: 'copy.pdf' })],
			[],
			options
		)

		expect(plans.map((plan) => plan.kind)).toEqual([
			'create',
			'duplicate-in-request',
		])
		expect(used).toBe(1)
	})

	it('treats a zero limit as no uploads', () => {
		const { plans } = planUploads([file(1)], [], { ...options, limit: 0 })

		expect(plans[0]).toMatchObject({ reason: 'QUOTA_EXCEEDED' })
	})
})
