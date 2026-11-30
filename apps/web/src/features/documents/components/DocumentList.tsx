'use client'

import { Spinner } from '@/components/ui/Spinner'
import { buttonClasses } from '@/components/ui/button-classes'
import { FileIcon } from '@/components/ui/icons'

import { describeError } from '@/lib/form-errors'
import { formatBytes, formatDate } from '@/lib/format'

import { useDocumentsQuery } from '../api'
import { StatusBadge } from './StatusBadge'

export function DocumentList() {
	const {
		data,
		isPending,
		isError,
		error,
		refetch,
		isRefetching,
		hasNextPage,
		fetchNextPage,
		isFetchingNextPage,
	} = useDocumentsQuery()

	const documents = data?.pages.flatMap((page) => page.documents) ?? []

	return (
		<section className='rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200'>
			<div className='flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3'>
				<h2 className='text-sm font-medium'>Documents</h2>
				{/* Statuses update live in a later release; refresh for now. */}
				<button
					type='button'
					onClick={() => void refetch()}
					disabled={isRefetching}
					className={buttonClasses('secondary', 'sm')}
				>
					{isRefetching && <Spinner className='size-3' />}
					Refresh
				</button>
			</div>

			{isPending ? (
				<ul className='divide-y divide-zinc-100' aria-busy>
					{[0, 1, 2].map((row) => (
						<li
							key={row}
							className='flex items-center gap-3 px-4 py-3.5'
						>
							<span className='h-4 w-1/3 animate-pulse rounded bg-zinc-100' />
							<span className='ml-auto h-4 w-16 animate-pulse rounded-full bg-zinc-100' />
						</li>
					))}
				</ul>
			) : isError ? (
				<div role='alert' className='px-4 py-10 text-center'>
					<p className='text-sm text-zinc-600'>
						{describeError(error)}
					</p>
					<button
						type='button'
						onClick={() => void refetch()}
						className='mt-3 text-sm font-medium text-indigo-600 hover:text-indigo-500'
					>
						Try again
					</button>
				</div>
			) : documents.length === 0 ? (
				<p className='px-4 py-12 text-center text-sm text-zinc-500'>
					No documents yet. Upload a receipt or invoice to get
					started.
				</p>
			) : (
				<>
					<ul className='divide-y divide-zinc-100'>
						{documents.map((document) => (
							<li
								key={document.id}
								className='flex items-center gap-3 px-4 py-3'
							>
								<FileIcon className='size-5 shrink-0 text-zinc-400' />
								<div className='min-w-0 flex-1'>
									<p className='truncate text-sm text-zinc-900'>
										{document.originalName}
									</p>
									<p className='text-xs text-zinc-500'>
										{formatDate(document.createdAt)} ·{' '}
										{formatBytes(document.sizeBytes)}
										{document.failureReason &&
											` · ${document.failureReason}`}
									</p>
								</div>
								<StatusBadge status={document.status} />
							</li>
						))}
					</ul>
					{hasNextPage && (
						<div className='border-t border-zinc-100 px-4 py-3 text-center'>
							<button
								type='button'
								onClick={() => void fetchNextPage()}
								disabled={isFetchingNextPage}
								className={buttonClasses('secondary', 'sm')}
							>
								{isFetchingNextPage && (
									<Spinner className='size-3' />
								)}
								Load more
							</button>
						</div>
					)}
				</>
			)}
		</section>
	)
}
