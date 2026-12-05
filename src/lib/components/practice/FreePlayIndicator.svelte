<script lang="ts">
	import Digits from '#lib/components/ui/Digits.svelte';
	import { freePlay } from '#lib/stores/freePlay.svelte.js';
	import { freeReading, freeSeconds } from '#lib/utils/freePlay.js';

	/**
	 * The free play timer, away from its panel: how long it's been going, on every page,
	 * and the way back to Today to stop it and log it. A stopped one stays up until it's
	 * logged or discarded, since that's the step most easily forgotten.
	 *
	 * On most pages it's a chip in a row of its own at the top, so it never sits on a
	 * page's own buttons, and it floats in the corner once the page scrolls. The shed
	 * screens are built to fit the window, so there it goes `inline`, in their header
	 * beside the practice clock, and reads the same way the clock does.
	 */
	let { inline = false }: { inline?: boolean } = $props();

	let now = $state(Date.now());
	let timer = $derived(freePlay.timer);
	let shown = $derived(!!timer && freePlay.panels === 0);
	let running = $derived(!!timer && timer.stoppedAt === null);
	let reading = $derived(freeReading(timer ? freeSeconds(timer, now) : 0));

	$effect(() => {
		if (!shown || !running) return;
		now = Date.now();
		const interval = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(interval);
	});

	const digits = (live: boolean) =>
		live ? 'text-accent-600 dark:text-accent-hot' : 'text-surface-500 dark:text-surface-300';
</script>

{#if shown}
	{#if inline}
		<a
			href="/practice#free-play"
			title={running ? 'Free play timer, on Today' : 'Log free play, on Today'}
			data-testid="free-play-indicator"
			class="focus-live flex min-h-11 shrink-0 items-center rounded-lg px-2 text-right transition-colors duration-150 hover:bg-surface-100 dark:hover:bg-surface-800"
		>
			<span>
				<span
					class="block font-display text-lg leading-tight font-bold md:text-xl {digits(running)}"
					><Digits value={reading} /></span
				>
				<span
					class="block text-label leading-tight whitespace-nowrap text-surface-500 uppercase dark:text-surface-300"
					>{running ? 'Free play' : 'Log free play'}</span
				>
			</span>
		</a>
	{:else}
		<div
			class="pointer-events-none sticky top-0 z-30 -mb-4 flex justify-end px-4 pt-3 md:-mb-6 md:px-8 md:pt-4"
		>
			<a
				href="/practice#free-play"
				title={running ? 'Free play timer, on Today' : 'Log free play, on Today'}
				data-testid="free-play-indicator"
				class="focus-live pointer-events-auto flex min-h-11 items-center gap-2.5 rounded-full border border-surface-200 bg-surface-50 py-1 pl-4 shadow-sm transition-colors duration-150 hover:bg-surface-100 dark:border-surface-700 dark:bg-surface-800 dark:hover:bg-surface-700 {running
					? 'pr-4'
					: 'pr-1.5'}"
			>
				<span class="text-label text-surface-500 uppercase dark:text-surface-300">Free play</span>
				<span class="font-display text-lg leading-none font-bold {digits(running)}"
					><Digits value={reading} /></span
				>
				{#if !running}
					<span
						class="flex min-h-8 items-center rounded-full bg-accent-500 px-3 text-sm font-medium text-white"
					>
						Log it
					</span>
				{/if}
			</a>
		</div>
	{/if}
{/if}
