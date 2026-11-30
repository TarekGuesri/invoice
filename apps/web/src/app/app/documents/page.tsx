import type { Metadata } from 'next'

import { DocumentsScreen } from '@/features/documents/components/DocumentsScreen'

export const metadata: Metadata = {
	title: 'Documents · invoice',
}

export default function DocumentsPage() {
	return <DocumentsScreen />
}
