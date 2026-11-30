// en-GB puts the day first; `en` would give `Nov 23, 2026`.
const dateFormat = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
})

/** Unambiguous in every locale, e.g. `23 Nov 2026`. */
export function formatDate(iso: string) {
	return dateFormat.format(new Date(iso))
}

export function formatBytes(bytes: number) {
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
