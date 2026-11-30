import { MAX_FILES_PER_REQUEST } from '@repo/shared'
import type { UploadIntentResult } from '@repo/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'

import { describeError } from '@/lib/form-errors'

import { authKeys } from '@/features/auth/api'

import { confirmUpload, createUploadIntents, documentKeys } from '../api'
import { runPool, sha256Hex, uploadToStorage } from '../lib/storage-upload'

export type UploadPhase =
	'hashing' | 'uploading' | 'done' | 'duplicate' | 'rejected' | 'error'

export interface UploadItem {
	key: string
	name: string
	size: number
	phase: UploadPhase
	/** 0 to 1 while uploading. */
	progress: number
	message?: string
}

/** Above this, no instance accepts the file, so it isn't even hashed. */
const HASH_CEILING_BYTES = 100 * 1024 * 1024
const PARALLEL_UPLOADS = 3

let nextKey = 0

/**
 * Hashes the dropped files, announces them to the API in batches, uploads
 * the new ones straight to storage and confirms each upload.
 */
export function useUploader() {
	const queryClient = useQueryClient()
	const [items, setItems] = useState<UploadItem[]>([])

	const update = useCallback((key: string, patch: Partial<UploadItem>) => {
		setItems((current) =>
			current.map((item) =>
				item.key === key ? { ...item, ...patch } : item
			)
		)
	}, [])

	const uploadBatch = useCallback(
		async (batch: { key: string; file: File }[]) => {
			const announced: { key: string; file: File; sha256: string }[] = []
			for (const { key, file } of batch) {
				if (file.size > HASH_CEILING_BYTES) {
					update(key, {
						phase: 'rejected',
						message: 'This file is too large',
					})
					continue
				}
				announced.push({ key, file, sha256: await sha256Hex(file) })
			}
			if (announced.length === 0) return

			let results: UploadIntentResult[]
			try {
				;({ results } = await createUploadIntents(
					announced.map(({ file, sha256 }) => ({
						filename: file.name,
						// Some systems leave the type empty; the API rejects it then.
						mimeType: file.type || 'application/octet-stream',
						size: file.size,
						sha256,
					}))
				))
			} catch (error) {
				for (const { key } of announced) {
					update(key, {
						phase: 'error',
						message: describeError(error),
					})
				}
				return
			} finally {
				// The quota counter on /me changed.
				void queryClient.invalidateQueries({
					queryKey: authKeys.session,
				})
			}

			const uploads = announced.flatMap(({ key, file }, index) => {
				const result = results[index]
				if (result?.status === 'upload') return [{ key, file, result }]
				if (result?.status === 'duplicate') {
					update(key, {
						phase: 'duplicate',
						message: 'Already uploaded',
					})
				} else {
					update(key, { phase: 'rejected', message: result?.message })
				}
				return []
			})

			await runPool(
				uploads,
				PARALLEL_UPLOADS,
				async ({ key, file, result }) => {
					update(key, { phase: 'uploading' })
					try {
						await uploadToStorage(result.upload, file, (progress) =>
							update(key, { progress })
						)
					} catch {
						update(key, {
							phase: 'error',
							message:
								"Couldn't send the file to storage. Try again.",
						})
						return
					}
					try {
						await confirmUpload(result.document.id)
						update(key, { phase: 'done', progress: 1 })
					} catch (error) {
						update(key, {
							phase: 'error',
							message: describeError(error),
						})
					}
				}
			)
		},
		[queryClient, update]
	)

	const addFiles = useCallback(
		async (files: File[]) => {
			const added = files.map((file) => ({
				key: `upload-${nextKey++}`,
				file,
			}))
			setItems((current) => [
				...added.map(({ key, file }) => ({
					key,
					name: file.name,
					size: file.size,
					phase: 'hashing' as const,
					progress: 0,
				})),
				...current,
			])

			for (let i = 0; i < added.length; i += MAX_FILES_PER_REQUEST) {
				await uploadBatch(added.slice(i, i + MAX_FILES_PER_REQUEST))
			}
			await queryClient.invalidateQueries({ queryKey: documentKeys.all })
		},
		[queryClient, uploadBatch]
	)

	const clearFinished = useCallback(() => {
		setItems((current) =>
			current.filter(
				(item) => item.phase === 'hashing' || item.phase === 'uploading'
			)
		)
	}, [])

	return { items, addFiles, clearFinished }
}
