'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { Logo } from '@/components/ui/Logo'

import { useSessionQuery } from '@/features/auth/api'
import { LogoutButton } from '@/features/auth/components/LogoutButton'

export function AppHeader() {
	const { data: session } = useSessionQuery()

	return (
		<header className='border-b border-zinc-200 bg-white'>
			<div className='mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4'>
				<div className='flex items-center gap-6'>
					<Link href='/app'>
						<Logo />
					</Link>
					<nav aria-label='Main' className='flex items-center gap-4'>
						<NavLink href='/app/documents'>Documents</NavLink>
					</nav>
				</div>
				<div className='flex min-w-0 items-center gap-3'>
					<span className='hidden truncate text-sm text-zinc-500 sm:inline'>
						{session?.user.email}
					</span>
					<LogoutButton />
				</div>
			</div>
		</header>
	)
}

interface NavLinkProps {
	href: string
	children: ReactNode
}

function NavLink({ href, children }: NavLinkProps) {
	const active = usePathname().startsWith(href)

	return (
		<Link
			href={href}
			aria-current={active ? 'page' : undefined}
			className={`text-sm font-medium ${
				active ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-900'
			}`}
		>
			{children}
		</Link>
	)
}
