import {
	DocumentListResponseSchema,
	DocumentResponseSchema,
	UploadIntentsResponseSchema,
} from '@repo/shared'
import type { UploadFile } from '@repo/shared'
import { useInfiniteQuery } from '@tanstack/react-query'

import { apiFetch } from '@/lib/api-client'

export const documentKeys = {
	all: ['documents'] as const,
	list: ['documents', 'list'] as const,
}

export function useDocumentsQuery() {
	return useInfiniteQuery({
		queryKey: documentKeys.list,
		queryFn: ({ pageParam }) =>
			apiFetch(
				`/documents${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
				DocumentListResponseSchema
			),
		initialPageParam: null as string | null,
		getNextPageParam: (page) => page.nextCursor,
	})
}

export function createUploadIntents(files: UploadFile[]) {
	return apiFetch('/documents/upload-intents', UploadIntentsResponseSchema, {
		method: 'POST',
		json: { files },
	})
}

export function confirmUpload(id: string) {
	return apiFetch(
		`/documents/${encodeURIComponent(id)}/confirm-upload`,
		DocumentResponseSchema,
		{ method: 'POST' }
	)
}
