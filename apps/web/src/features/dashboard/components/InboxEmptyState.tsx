import Link from 'next/link'

import { buttonClasses } from '@/components/ui/button-classes'
import { SparklesIcon, UploadIcon } from '@/components/ui/icons'

/** Shown until the dashboard ships (M4). */
export function InboxEmptyState() {
	return (
		<section className='rounded-2xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-zinc-200'>
			<span className='mx-auto grid size-12 place-items-center rounded-xl bg-indigo-50 text-indigo-600'>
				<SparklesIcon className='size-6' />
			</span>
			<h1 className='mt-5 text-xl font-semibold tracking-tight'>
				Your inbox is ready
			</h1>
			<p className='mx-auto mt-2 max-w-md text-sm text-pretty text-zinc-600'>
				Upload receipts and invoices, and they are read for you: vendor,
				date, amounts and tax. Spending charts arrive in a later
				release.
			</p>
			<Link
				href='/app/documents'
				className={`${buttonClasses('primary')} mt-6`}
			>
				<UploadIcon className='size-4' />
				Upload documents
			</Link>
		</section>
	)
}
