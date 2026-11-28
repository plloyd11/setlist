<script lang="ts">
	import { MORE_REACTIONS, QUICK_REACTIONS } from '#lib/utils/reactions.js';

	/**
	 * The way to add a reaction: a button that opens a small sheet of emoji. Not a full
	 * emoji keyboard: the ones a band reaches for, then a few rows more.
	 */
	let { onpick }: { onpick: (emoji: string) => void } = $props();

	const uid = $props.id();
	let open = $state(false);
	let root = $state<HTMLElement | null>(null);
	let trigger = $state<HTMLButtonElement | null>(null);
	/** How far the sheet is pulled back so it stays on a narrow screen */
	let shift = $state(0);

	function toggle() {
		open = !open;
		if (!open || !trigger) return;
		const width = Math.min(304, window.innerWidth - 64);
		const overflow = trigger.getBoundingClientRect().left + width - (window.innerWidth - 12);
		shift = Math.max(0, overflow);
	}

	function pick(emoji: string) {
		open = false;
		onpick(emoji);
		trigger?.focus();
	}

	const emojiButton =
		'focus-live flex h-9 w-9 items-center justify-center rounded-lg text-lg leading-none transition-colors duration-150 hover:bg-surface-100 dark:hover:bg-surface-700';
</script>

<svelte:document
	onpointerdown={(event) => {
		if (open && root && !root.contains(event.target as Node)) open = false;
	}}
	onkeydown={(event) => {
		if (!open || event.key !== 'Escape') return;
		event.preventDefault();
		open = false;
		trigger?.focus();
	}}
/>

<div bind:this={root} class="relative">
	<button
		bind:this={trigger}
		type="button"
		aria-expanded={open}
		aria-controls="{uid}-sheet"
		onclick={toggle}
		class="focus-live inline-flex items-center gap-1 rounded px-1.5 py-1.5 text-xs font-medium text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-200"
	>
		<svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" aria-hidden="true">
			<path
				d="M13.5 8.5a5.5 5.5 0 1 1-6-5.48M5.75 9.5a2.6 2.6 0 0 0 4.5 0M6 6.75h.01M10 6.75h.01M12.5 1.5v4M10.5 3.5h4"
				stroke="currentColor"
				stroke-width="1.3"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		React
	</button>
	{#if open}
		<div
			id="{uid}-sheet"
			role="group"
			aria-label="Pick a reaction"
			style="left: {-shift}px"
			class="absolute bottom-full z-20 mb-1 w-[19rem] max-w-[calc(100vw-4rem)] rounded-xl border border-surface-200 bg-surface-50 p-2 shadow-lg dark:border-surface-600 dark:bg-surface-800"
		>
			<div
				class="flex flex-wrap gap-0.5 border-b border-surface-200 pb-1.5 dark:border-surface-700"
			>
				{#each QUICK_REACTIONS as emoji (emoji)}
					<button
						type="button"
						onclick={() => pick(emoji)}
						aria-label="React with {emoji}"
						class={emojiButton}
					>
						{emoji}
					</button>
				{/each}
			</div>
			<div class="flex max-h-44 flex-wrap gap-0.5 overflow-y-auto pt-1.5">
				{#each MORE_REACTIONS as emoji (emoji)}
					<button
						type="button"
						onclick={() => pick(emoji)}
						aria-label="React with {emoji}"
						class={emojiButton}
					>
						{emoji}
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>
