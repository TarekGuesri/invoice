import type { DocumentStatus } from '@repo/shared'

import { Spinner } from '@/components/ui/Spinner'
import { ClockIcon } from '@/components/ui/icons'

const STATUSES: Record<
	DocumentStatus,
	{ label: string; className: string; hint?: string }
> = {
	UPLOADED: {
		label: 'Not uploaded',
		className: 'bg-zinc-100 text-zinc-600 ring-zinc-200',
	},
	QUEUED: {
		label: 'Queued',
		className: 'bg-sky-50 text-sky-700 ring-sky-200',
		hint: 'Waiting for its turn to be read',
	},
	PROCESSING: {
		label: 'Processing',
		className: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
	},
	RATE_LIMITED: {
		label: 'Rate limited',
		className: 'bg-amber-50 text-amber-800 ring-amber-200',
		hint: 'The AI provider asked us to slow down. It will retry automatically.',
	},
	NEEDS_REVIEW: {
		label: 'Needs review',
		className: 'bg-orange-50 text-orange-700 ring-orange-200',
	},
	DONE: {
		label: 'Done',
		className: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
	},
	FAILED: {
		label: 'Failed',
		className: 'bg-rose-50 text-rose-700 ring-rose-200',
	},
}

interface StatusBadgeProps {
	status: DocumentStatus
}

export function StatusBadge({ status }: StatusBadgeProps) {
	const { label, className, hint } = STATUSES[status]

	return (
		<span
			className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${className}`}
			title={hint}
		>
			{status === 'PROCESSING' && <Spinner className='size-3' />}
			{status === 'RATE_LIMITED' && <ClockIcon className='size-3.5' />}
			{label}
		</span>
	)
}
