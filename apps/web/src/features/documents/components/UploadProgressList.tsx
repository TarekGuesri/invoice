import { Spinner } from '@/components/ui/Spinner'
import { AlertIcon, CheckIcon, FileIcon } from '@/components/ui/icons'

import { formatBytes } from '@/lib/format'

import type { UploadItem } from '../hooks/use-uploader'

interface UploadProgressListProps {
	items: UploadItem[]
	onClear: () => void
}

/** What happened to each file of the current session's drops. */
export function UploadProgressList({
	items,
	onClear,
}: UploadProgressListProps) {
	if (items.length === 0) return null
	const busy = items.some(
		(item) => item.phase === 'hashing' || item.phase === 'uploading'
	)

	return (
		<section
			aria-label='Uploads'
			className='rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200'
		>
			<div className='flex items-center justify-between border-b border-zinc-100 px-4 py-2.5'>
				<h2 className='text-sm font-medium'>Uploads</h2>
				{!busy && (
					<button
						type='button'
						onClick={onClear}
						className='text-xs font-medium text-zinc-500 hover:text-zinc-900'
					>
						Clear
					</button>
				)}
			</div>
			<ul className='divide-y divide-zinc-100' aria-live='polite'>
				{items.map((item) => (
					<li
						key={item.key}
						className='flex items-center gap-3 px-4 py-3'
					>
						<FileIcon className='size-5 shrink-0 text-zinc-400' />
						<div className='min-w-0 flex-1'>
							<div className='flex items-baseline justify-between gap-3'>
								<p className='truncate text-sm text-zinc-900'>
									{item.name}
								</p>
								<span className='shrink-0 text-xs text-zinc-400'>
									{formatBytes(item.size)}
								</span>
							</div>
							<UploadItemStatus item={item} />
						</div>
					</li>
				))}
			</ul>
		</section>
	)
}

function UploadItemStatus({ item }: { item: UploadItem }) {
	switch (item.phase) {
		case 'hashing':
			return (
				<p className='mt-1 flex items-center gap-1.5 text-xs text-zinc-500'>
					<Spinner className='size-3' />
					Preparing…
				</p>
			)
		case 'uploading':
			return (
				<div
					className='mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100'
					role='progressbar'
					aria-label={`Uploading ${item.name}`}
					aria-valuenow={Math.round(item.progress * 100)}
					aria-valuemin={0}
					aria-valuemax={100}
				>
					<div
						className='h-full rounded-full bg-indigo-500 transition-[width]'
						style={{
							width: `${Math.max(item.progress, 0.03) * 100}%`,
						}}
					/>
				</div>
			)
		case 'done':
			return (
				<p className='mt-1 flex items-center gap-1.5 text-xs text-emerald-700'>
					<CheckIcon className='size-3.5' />
					Uploaded, queued for reading
				</p>
			)
		case 'duplicate':
			return (
				<p className='mt-1 text-xs text-zinc-500'>
					Already uploaded, skipped
				</p>
			)
		case 'rejected':
		case 'error':
			return (
				<p className='mt-1 flex items-center gap-1.5 text-xs text-rose-700'>
					<AlertIcon className='size-3.5 shrink-0' />
					{item.message ?? 'This file was not uploaded'}
				</p>
			)
	}
}
