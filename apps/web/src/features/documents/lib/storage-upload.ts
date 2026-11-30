import type { UploadTarget } from '@repo/shared'

/** Lowercase hex SHA-256 of a file, the API's dedup key. */
export async function sha256Hex(file: Blob) {
	const digest = await crypto.subtle.digest(
		'SHA-256',
		await file.arrayBuffer()
	)
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('')
}

/**
 * Sends a file straight to object storage with a presigned URL. Uses XHR
 * because fetch can't report upload progress.
 */
export function uploadToStorage(
	target: UploadTarget,
	file: Blob,
	onProgress: (fraction: number) => void
) {
	return new Promise<void>((resolve, reject) => {
		const xhr = new XMLHttpRequest()
		xhr.open(target.method, target.url)
		for (const [name, value] of Object.entries(target.headers)) {
			xhr.setRequestHeader(name, value)
		}
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) onProgress(event.loaded / event.total)
		}
		xhr.onload = () => {
			if (xhr.status >= 200 && xhr.status < 300) resolve()
			else reject(new Error(`Storage answered ${xhr.status}`))
		}
		xhr.onerror = () => reject(new Error('Upload failed'))
		xhr.send(file)
	})
}

/** Runs `task` over `items` with at most `limit` in flight. */
export async function runPool<T>(
	items: T[],
	limit: number,
	task: (item: T) => Promise<void>
) {
	const queue = [...items]
	const workers = Array.from(
		{ length: Math.min(limit, queue.length) },
		async () => {
			for (let item = queue.shift(); item; item = queue.shift()) {
				await task(item)
			}
		}
	)
	await Promise.all(workers)
}
