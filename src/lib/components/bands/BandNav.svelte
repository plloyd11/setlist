<script lang="ts">
	import { page } from '$app/state';
	import { badgeText, notifications } from '#lib/stores/notifications.svelte.js';
	import BandLogo from './BandLogo.svelte';

	interface Props {
		band: { id: string; name: string; logo_url: string | null; logo_dark_url: string | null };
	}

	let { band }: Props = $props();

	// The rail's own drawings where a tab is the band's copy of a page there (home, songs,
	// setlists, settings), so the two navs read as one set
	const ICONS = {
		dashboard:
			'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
		songs:
			'M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z',
		setlists: 'M4 6h16M4 10h16M4 14h10M4 18h10',
		// A waveform: what a demo is before it's a song
		demos: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2',
		calendar:
			'M8 3v4M16 3v4M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z',
		notifications:
			'M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.66V5a2 2 0 10-4 0v.34A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
		settings:
			'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z'
	};

	// Members live in Settings, with the band's name and logo
	const tabs = $derived([
		{ href: `/bands/${band.id}`, label: 'Dashboard', icon: ICONS.dashboard, exact: true },
		{ href: `/bands/${band.id}/songs`, label: 'Songs', icon: ICONS.songs, exact: false },
		{ href: `/bands/${band.id}/setlists`, label: 'Setlists', icon: ICONS.setlists, exact: false },
		{ href: `/bands/${band.id}/demos`, label: 'Demos', icon: ICONS.demos, exact: false },
		{ href: `/bands/${band.id}/calendar`, label: 'Calendar', icon: ICONS.calendar, exact: false },
		{
			href: `/bands/${band.id}/notifications`,
			label: 'Notifications',
			icon: ICONS.notifications,
			exact: false
		},
		{ href: `/bands/${band.id}/settings`, label: 'Settings', icon: ICONS.settings, exact: false }
	]);

	function isActive(pathname: string, href: string, exact: boolean): boolean {
		if (exact) return pathname === href;
		return pathname.startsWith(href);
	}

	/** What's waiting for you in this band, shown on its Notifications tab */
	let unread = $derived(notifications.byBand[band.id] ?? 0);

	// Seven tabs don't fit a phone: scroll the current one into the strip, or
	// Notifications and Settings land clipped at the edge with nothing marked active.
	let mobileNav: HTMLElement | undefined = $state();
	$effect(() => {
		page.url.pathname;
		const active = mobileNav?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!mobileNav || !active) return;
		mobileNav.scrollLeft = active.offsetLeft - (mobileNav.clientWidth - active.offsetWidth) / 2;
	});
</script>

{#snippet icon(d: string)}
	<svg
		xmlns="http://www.w3.org/2000/svg"
		width="16"
		height="16"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		class="shrink-0"
		aria-hidden="true"><path {d}></path></svg
	>
{/snippet}

{#snippet count()}
	<span
		data-testid="band-unread"
		class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent-500 px-1.5 text-xs leading-none font-bold text-white"
	>
		{badgeText(unread)}<span class="sr-only"> unread</span>
	</span>
{/snippet}

<!-- Desktop: secondary sidebar to the right of the icon rail -->
<aside
	class="hidden w-56 shrink-0 flex-col border-r border-surface-200 bg-surface-50 md:flex dark:border-surface-800 dark:bg-surface-900"
>
	<div
		class="flex h-16 shrink-0 items-center gap-3 border-b border-surface-200 px-4 dark:border-surface-800"
	>
		{#if band.logo_url || band.logo_dark_url}
			<BandLogo logoUrl={band.logo_url} logoDarkUrl={band.logo_dark_url} name={band.name} />
		{/if}
		<h1 class="truncate font-display text-lg text-surface-900 dark:text-surface-100">
			{band.name}
		</h1>
	</div>

	<nav class="flex-1 space-y-1 overflow-y-auto px-3 py-3">
		{#each tabs as tab}
			<a
				href={tab.href}
				aria-current={isActive(page.url.pathname, tab.href, tab.exact) ? 'page' : undefined}
				class="focus-live flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors
					{isActive(page.url.pathname, tab.href, tab.exact)
					? 'bg-surface-200/70 font-semibold text-surface-950 dark:bg-surface-800 dark:text-surface-50'
					: 'font-medium text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-800'}"
			>
				{@render icon(tab.icon)}
				<span class="min-w-0 flex-1 truncate">{tab.label}</span>
				{#if tab.label === 'Notifications' && unread > 0}
					{@render count()}
				{/if}
			</a>
		{/each}
	</nav>
</aside>

<!-- Mobile: band header + horizontal tabs -->
<div class="md:hidden">
	<div
		class="flex items-center gap-3 border-b border-surface-200 px-4 py-4 dark:border-surface-700"
	>
		{#if band.logo_url || band.logo_dark_url}
			<BandLogo logoUrl={band.logo_url} logoDarkUrl={band.logo_dark_url} name={band.name} />
		{/if}
		<h1 class="font-display text-2xl text-surface-900 dark:text-surface-100">
			{band.name}
		</h1>
	</div>
	<nav
		bind:this={mobileNav}
		class="relative flex overflow-x-auto border-b border-surface-200 px-4 dark:border-surface-700"
	>
		{#each tabs as tab}
			<a
				href={tab.href}
				aria-current={isActive(page.url.pathname, tab.href, tab.exact) ? 'page' : undefined}
				class="focus-live flex min-h-11 items-center border-b-2 px-4 text-sm font-medium whitespace-nowrap transition-colors
					{isActive(page.url.pathname, tab.href, tab.exact)
					? 'border-accent-500 text-accent-600 dark:text-accent-400'
					: 'border-transparent text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-200'}"
			>
				<span class="mr-1.5">{@render icon(tab.icon)}</span>
				{tab.label}
				{#if tab.label === 'Notifications' && unread > 0}
					<span class="ml-1.5">{@render count()}</span>
				{/if}
			</a>
		{/each}
	</nav>
</div>
