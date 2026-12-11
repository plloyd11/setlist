<script lang="ts" module>
	export interface DeckCard {
		/** A version's or a riff's id */
		id: string;
		href: string;
		/** "Demo · v3", or "Riff 2" */
		kicker: string;
		name: string;
		by: string;
		seconds: number | null;
		peaks: number[] | null;
		comments: number;
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { formatDuration } from '#lib/utils/duration.js';

	/**
	 * A demo's riffs, dealt out as cards: the demo itself first, then each riff in
	 * the order it was added, then an empty slot to add one. A card is a link, so
	 * flipping is a navigation the page keeps its place through (and preloads on
	 * hover). The one playing is raised on a copper edge, and its lamp lights while
	 * it plays. Arrow keys move along the cards; Previous and Next flip.
	 */
	let {
		cards,
		selectedId,
		playing = false,
		onadd
	}: {
		cards: DeckCard[];
		selectedId: string;
		playing?: boolean;
		onadd: () => void;
	} = $props();

	let strip: HTMLOListElement | undefined = $state();

	let index = $derived(
		Math.max(
			0,
			cards.findIndex((card) => card.id === selectedId)
		)
	);
	let previous = $derived(index > 0 ? cards[index - 1] : null);
	let next = $derived(index < cards.length - 1 ? cards[index + 1] : null);

	// The card that's on is kept in view as the deck is flipped. Only the strip
	// scrolls: scrollIntoView would move the page too, and take it away from a
	// comment a notification's link has just scrolled to.
	$effect(() => {
		void selectedId;
		void tick().then(() => {
			const card = strip?.querySelector('[aria-current="true"]')?.closest('li');
			if (!strip || !(card instanceof HTMLElement)) return;
			const left = card.offsetLeft;
			const right = left + card.offsetWidth;
			if (left < strip.scrollLeft) strip.scrollLeft = left;
			else if (right > strip.scrollLeft + strip.clientWidth) {
				strip.scrollLeft = right - strip.clientWidth;
			}
		});
	});

	function moveFocus(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		const items = [...(strip?.querySelectorAll<HTMLElement>('[data-deck-card]') ?? [])];
		const at = items.indexOf(document.activeElement as HTMLElement);
		if (at === -1) return;
		const to = items[at + (e.key === 'ArrowRight' ? 1 : -1)];
		if (!to) return;
		e.preventDefault();
		to.focus();
	}

	const stepButton =
		'focus-live flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-surface-300 text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700';
</script>

<section aria-labelledby="deck-heading" class="mt-4">
	<div class="flex items-center gap-3">
		<h2
			id="deck-heading"
			class="font-display text-lg font-semibold text-surface-900 dark:text-surface-100"
		>
			Riffs
		</h2>
		<span class="text-sm text-surface-500 dark:text-surface-300">
			{cards.length - 1 === 0
				? 'None yet'
				: `${cards.length - 1} ${cards.length - 1 === 1 ? 'riff' : 'riffs'}`}
		</span>
		{#if cards.length > 1}
			<div class="ml-auto flex items-center gap-1">
				{#if previous}
					<a
						href={previous.href}
						data-sveltekit-reset="false"
						data-sveltekit-noscroll
						class={stepButton}
						aria-label="Previous card"
						title="Previous card"
					>
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
							<path
								d="M10 3.5 5.5 8l4.5 4.5"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</a>
				{:else}
					<span class="{stepButton} opacity-40" aria-hidden="true">
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none">
							<path
								d="M10 3.5 5.5 8l4.5 4.5"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</span>
				{/if}
				{#if next}
					<a
						href={next.href}
						data-sveltekit-reset="false"
						data-sveltekit-noscroll
						class={stepButton}
						aria-label="Next card"
						title="Next card"
					>
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
							<path
								d="M6 3.5 10.5 8 6 12.5"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</a>
				{:else}
					<span class="{stepButton} opacity-40" aria-hidden="true">
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none">
							<path
								d="M6 3.5 10.5 8 6 12.5"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</span>
				{/if}
			</div>
		{/if}
	</div>

	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<ol
		bind:this={strip}
		onkeydown={moveFocus}
		class="relative -mx-1 mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pt-1.5 pb-3"
	>
		{#each cards as card (card.id)}
			{@const on = card.id === selectedId}
			<li class="w-44 shrink-0 snap-start" data-testid="deck-card">
				<a
					href={card.href}
					data-deck-card
					data-sveltekit-reset="false"
					data-sveltekit-noscroll
					aria-current={on ? 'true' : undefined}
					class="focus-live flex h-full flex-col gap-2 rounded-xl border bg-surface-50 p-3 motion-safe:transition-[transform,box-shadow,border-color] motion-safe:duration-150 dark:bg-surface-800 {on
						? '-translate-y-1 border-accent-500 shadow-md dark:border-accent-400'
						: 'border-surface-200 hover:-translate-y-0.5 hover:border-surface-300 dark:border-surface-700 dark:hover:border-surface-600'}"
				>
					<span class="flex items-center gap-1.5">
						<span
							class="h-1.5 w-1.5 shrink-0 rounded-full {on && playing
								? 'bg-neon-600 shadow-glow-neon dark:bg-neon-400'
								: on
									? 'bg-accent-500 dark:bg-accent-400'
									: 'bg-surface-300 dark:bg-surface-600'}"
							aria-hidden="true"
						></span>
						<span class="truncate text-label text-surface-500 uppercase dark:text-surface-300">
							{card.kicker}
						</span>
					</span>
					<span
						class="truncate text-sm font-semibold text-surface-900 dark:text-surface-100"
						title={card.name}
					>
						{card.name}
					</span>
					<span class="flex h-8 items-center gap-px" aria-hidden="true">
						{#if card.peaks}
							{#each card.peaks as peak, i (i)}
								<span
									class="w-0.5 shrink-0 rounded-full {on
										? 'bg-accent-500 dark:bg-accent-400'
										: 'bg-surface-300 dark:bg-surface-500'}"
									style:height="{Math.max(8, Math.round(peak * 100))}%"
								></span>
							{/each}
						{:else}
							<span class="h-px w-full bg-surface-300 dark:bg-surface-600"></span>
						{/if}
					</span>
					<span
						class="mt-auto flex items-center gap-2 text-xs text-surface-500 dark:text-surface-300"
					>
						<span class="min-w-0 flex-1 truncate">{card.by}</span>
						{#if card.comments > 0}
							<span class="inline-flex shrink-0 items-center gap-0.5">
								<svg viewBox="0 0 16 16" class="h-3 w-3" fill="none" aria-hidden="true">
									<path
										d="M2.5 4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8l-3 2.5v-2.5h-.5a2 2 0 0 1-2-2v-4Z"
										stroke="currentColor"
										stroke-width="1.3"
										stroke-linejoin="round"
									/>
								</svg>
								{card.comments}<span class="sr-only">
									{card.comments === 1 ? 'comment' : 'comments'}</span
								>
							</span>
						{/if}
						{#if card.seconds}
							<span class="shrink-0 font-medium text-surface-700 dark:text-surface-200">
								{formatDuration(Math.round(card.seconds))}
							</span>
						{/if}
					</span>
				</a>
			</li>
		{/each}
		<li class="w-44 shrink-0 snap-start">
			<button
				type="button"
				data-deck-card
				onclick={onadd}
				class="focus-live flex h-full min-h-36 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-surface-300 p-3 text-center text-surface-600 transition-colors duration-150 hover:border-accent-500 hover:text-accent-700 dark:border-surface-600 dark:text-surface-300 dark:hover:border-accent-400 dark:hover:text-accent-300"
			>
				<span class="font-display text-2xl leading-none" aria-hidden="true">+</span>
				<span class="text-sm font-semibold">Add a riff</span>
				<span class="text-xs">Record one, or upload a file</span>
			</button>
		</li>
	</ol>
</section>
