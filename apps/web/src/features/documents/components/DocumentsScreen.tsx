'use client'

import { useUploader } from '../hooks/use-uploader'
import { DocumentList } from './DocumentList'
import { UploadDropzone } from './UploadDropzone'
import { UploadProgressList } from './UploadProgressList'

export function DocumentsScreen() {
	const { items, addFiles, clearFinished } = useUploader()

	return (
		<div className='space-y-6'>
			<h1 className='text-xl font-semibold tracking-tight'>Documents</h1>
			<UploadDropzone onFiles={(files) => void addFiles(files)} />
			<UploadProgressList items={items} onClear={clearFinished} />
			<DocumentList />
		</div>
	)
}
