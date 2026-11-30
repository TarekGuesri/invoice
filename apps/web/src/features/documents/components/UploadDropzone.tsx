'use client'

import { ACCEPTED_MIME_TYPES } from '@repo/shared'
import { useId, useState } from 'react'
import type { DragEvent } from 'react'

import { UploadIcon } from '@/components/ui/icons'

import { useSessionQuery } from '@/features/auth/api'

interface UploadDropzoneProps {
	onFiles: (files: File[]) => void
}

export function UploadDropzone({ onFiles }: UploadDropzoneProps) {
	const inputId = useId()
	const [dragging, setDragging] = useState(false)
	const { data: session } = useSessionQuery()
	const usage = session?.usage

	const onDrop = (event: DragEvent) => {
		event.preventDefault()
		setDragging(false)
		const files = Array.from(event.dataTransfer.files)
		if (files.length > 0) onFiles(files)
	}

	return (
		<div>
			{/* Before the label, so the label can show its focus ring. */}
			<input
				id={inputId}
				type='file'
				multiple
				accept={ACCEPTED_MIME_TYPES.join(',')}
				className='peer sr-only'
				onChange={(event) => {
					const files = Array.from(event.target.files ?? [])
					// Lets the same file be picked again after a failure.
					event.target.value = ''
					if (files.length > 0) onFiles(files)
				}}
			/>
			<label
				htmlFor={inputId}
				onDragOver={(event) => {
					event.preventDefault()
					setDragging(true)
				}}
				onDragLeave={() => setDragging(false)}
				onDrop={onDrop}
				className={`peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-indigo-600 flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
					dragging
						? 'border-indigo-400 bg-indigo-50/60'
						: 'border-zinc-300 bg-white hover:border-zinc-400'
				}`}
			>
				<span className='grid size-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600'>
					<UploadIcon className='size-5' />
				</span>
				<span className='mt-4 text-sm font-medium text-zinc-900'>
					Drop receipts and invoices here, or{' '}
					<span className='text-indigo-600'>browse</span>
				</span>
				<span className='mt-1 text-xs text-zinc-500'>
					PDF, JPEG, PNG or WebP · one receipt or invoice per file
				</span>
			</label>
			<div className='mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-xs text-zinc-500'>
				<p className='max-w-xl'>
					This instance reads files with the Gemini API free tier,
					where Google may use what you send to improve its products.{' '}
					<strong className='font-medium text-zinc-700'>
						Don’t upload real financial documents.
					</strong>
				</p>
				{usage && (
					<p className='whitespace-nowrap'>
						{usage.uploads} of {usage.limit} uploads used today
					</p>
				)}
			</div>
		</div>
	)
}
