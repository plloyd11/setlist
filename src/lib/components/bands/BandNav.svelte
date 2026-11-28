<script lang="ts">
	import { page } from '$app/state';
	import { badgeText, notifications } from '#lib/stores/notifications.svelte.js';
	import BandLogo from './BandLogo.svelte';

	interface Props {
		band: { id: string; name: string; logo_url: string | null; logo_dark_url: string | null };
	}

	let { band }: Props = $props();

	const tabs = $derived([
		{ href: `/bands/${band.id}`, label: 'Dashboard', exact: true },
		{ href: `/bands/${band.id}/songs`, label: 'Songs', exact: false },
		{ href: `/bands/${band.id}/setlists`, label: 'Setlists', exact: false },
		{ href: `/bands/${band.id}/demos`, label: 'Demos', exact: false },
		{ href: `/bands/${band.id}/notifications`, label: 'Notifications', exact: false },
		{ href: `/bands/${band.id}/members`, label: 'Members', exact: false },
		{ href: `/bands/${band.id}/settings`, label: 'Settings', exact: false }
	]);

	function isActive(pathname: string, href: string, exact: boolean): boolean {
		if (exact) return pathname === href;
		return pathname.startsWith(href);
	}

	/** What's waiting for you in this band, shown on its Notifications tab */
	let unread = $derived(notifications.byBand[band.id] ?? 0);
	const BELL =
		'M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.66V5a2 2 0 10-4 0v.34A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9';

	// Seven tabs don't fit a phone: scroll the current one into the strip, or
	// Members and Settings land clipped at the edge with nothing marked active.
	let mobileNav: HTMLElement | undefined = $state();
	$effect(() => {
		page.url.pathname;
		const active = mobileNav?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!mobileNav || !active) return;
		mobileNav.scrollLeft = active.offsetLeft - (mobileNav.clientWidth - active.offsetWidth) / 2;
	});
</script>

{#snippet bell()}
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
		aria-hidden="true"><path d={BELL}></path></svg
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
				{#if tab.label === 'Notifications'}
					{@render bell()}
				{/if}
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
				{#if tab.label === 'Notifications'}
					<span class="mr-1.5">{@render bell()}</span>
				{/if}
				{tab.label}
				{#if tab.label === 'Notifications' && unread > 0}
					<span class="ml-1.5">{@render count()}</span>
				{/if}
			</a>
		{/each}
	</nav>
</div>
