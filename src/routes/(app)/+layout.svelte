<script lang="ts">
	import Sidebar from '#lib/components/layout/Sidebar.svelte';
	import BottomNav from '#lib/components/layout/BottomNav.svelte';
	import FreePlayIndicator from '#lib/components/practice/FreePlayIndicator.svelte';
	import RigIndicator from '#lib/components/practice/RigIndicator.svelte';
	import TourOverlay from '#lib/components/tour/TourOverlay.svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { footswitch } from '#lib/stores/footswitch.svelte.js';
	import { freePlay } from '#lib/stores/freePlay.svelte.js';
	import { connectNotifications, refreshNotifications } from '#lib/stores/notifications.svelte.js';
	import { whatsNew } from '#lib/stores/whatsNew.svelte.js';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { createRigCloud } from '#lib/utils/rigCloud.js';

	let { data, children } = $props();

	// Uploaded IRs follow the account. This only says whose it is: nothing is fetched
	// until a rig screen is opened.
	let userId = $derived(data.user?.id);
	$effect(() => {
		rig.connect(userId ? createRigCloud(data.supabase, userId) : null);
	});

	// What's waiting from the bands: counted on each page, and when the tab is looked at
	// again, which is when a bandmate's comment is most likely to have landed
	$effect(() => {
		connectNotifications(userId ? data.supabase : null, userId ?? null);
	});
	afterNavigate(() => void refreshNotifications());

	// A page turner or MIDI pedal is listened for everywhere: the rig's pedals work on any page
	$effect(() => {
		footswitch.connect();
	});

	// A free play timer keeps going from page to page, and shows on each of them
	$effect(() => {
		freePlay.connect(userId ?? null);
	});

	// Whether this browser has read the newest release's notes, for the dot by What's new
	$effect(() => {
		whatsNew.connect();
	});

	// A phone on a music stand needs every pixel; the shed screen has a Back link
	let immersive = $derived(
		page.route.id === '/(app)/songs/[id]/practice' ||
			page.route.id === '/(app)/demos/[id]/practice' ||
			page.route.id === '/(app)/exercises/[id]'
	);
</script>

<!-- app-shell is a print-CSS hook (see the print editor page) -->
<svelte:head>
	<link
		rel="preload"
		href="/fonts/klima/klima-regular-web.woff2"
		as="font"
		type="font/woff2"
		crossorigin="anonymous"
	/>
	<link
		rel="preload"
		href="/fonts/cartridge/Cartridge-Bold.woff2"
		as="font"
		type="font/woff2"
		crossorigin="anonymous"
	/>
</svelte:head>

<svelte:window
	onstorage={(event) => {
		freePlay.sync(event.key);
		whatsNew.sync(event.key);
	}}
/>

<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'visible') void refreshNotifications();
	}}
/>

<div class="app-shell flex h-dvh bg-surface-50 dark:bg-surface-950">
	<Sidebar user={data.user} />
	<main class="relative flex-1 overflow-y-auto {immersive ? '' : 'pb-16'} md:pb-0">
		<!-- The shed screens fit the window, so they show it in their own header -->
		{#if !immersive}
			<FreePlayIndicator />
		{/if}
		{@render children()}
	</main>
	{#if !immersive}
		<BottomNav />
	{/if}
	<RigIndicator />
</div>
<TourOverlay user={data.user} supabase={data.supabase} />
