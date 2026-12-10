<script lang="ts">
	import { page } from '$app/state';
	import { badgeText, notifications } from '#lib/stores/notifications.svelte.js';
	import { whatsNew } from '#lib/stores/whatsNew.svelte.js';

	const navItems = [
		{
			href: '/dashboard',
			label: 'Home',
			icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6'
		},
		{
			href: '/songs',
			label: 'Songs',
			icon: 'M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z'
		},
		{
			href: '/setlists',
			label: 'Setlists',
			icon: 'M4 6h16M4 10h16M4 14h10M4 18h10'
		},
		{
			href: '/practice',
			label: 'Practice',
			icon: 'M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664zM21 12a9 9 0 11-18 0 9 9 0 0118 0z'
		},
		{
			// Seven is all a phone has room for, so Ideas has the Rig's place here: a phone
			// rarely has an interface plugged in, and it always has a microphone. The Rig is
			// still reached from Ideas and from the practice screens.
			href: '/ideas',
			label: 'Ideas',
			icon: 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v4'
		},
		{
			href: '/bands',
			label: 'Bands',
			icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z'
		},
		{
			href: '/settings',
			label: 'Settings',
			icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z'
		}
	];

	function isActive(pathname: string, href: string): boolean {
		if (href === '/dashboard') return pathname === '/dashboard';
		// The shed screen lives under a song's address but belongs to Practice
		if (pathname.endsWith('/practice') || pathname.startsWith('/exercises')) {
			return href === '/practice';
		}
		return pathname.startsWith(href);
	}
</script>

<nav
	class="fixed right-0 bottom-0 left-0 z-50 flex border-t border-surface-200 bg-surface-50 pb-[env(safe-area-inset-bottom)] md:hidden dark:border-surface-800 dark:bg-surface-900"
>
	{#each navItems as item}
		<a
			href={item.href}
			aria-current={isActive(page.url.pathname, item.href) ? 'page' : undefined}
			class="focus-live flex flex-1 flex-col items-center gap-0.5 py-2 text-label tracking-normal transition-colors
				{isActive(page.url.pathname, item.href)
				? 'font-bold text-surface-950 dark:text-surface-50'
				: 'font-medium text-surface-500 dark:text-surface-300'}"
		>
			<span class="relative">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"><path d={item.icon}></path></svg
				>
				{#if item.href === '/bands' && notifications.total > 0}
					<span
						class="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[0.625rem] leading-none font-bold text-white"
					>
						{badgeText(notifications.total)}<span class="sr-only"> unread</span>
					</span>
				{/if}
				<!-- A phone has no rail, so a new release's dot goes where its notes are linked from -->
				{#if item.href === '/settings' && whatsNew.unseen}
					<span
						aria-hidden="true"
						class="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-accent-500 ring-2 ring-surface-50 dark:ring-surface-900"
					></span>
				{/if}
			</span>

			{item.label}
			{#if item.href === '/settings' && whatsNew.unseen}<span class="sr-only">, new release</span
				>{/if}
		</a>
	{/each}
</nav>
