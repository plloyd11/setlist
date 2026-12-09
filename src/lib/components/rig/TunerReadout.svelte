<script lang="ts">
	import Digits from '#lib/components/ui/Digits.svelte';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { IN_TUNE_CENTS, describeTuning, formatCents, formatNote } from '#lib/utils/rigFormat.js';

	/**
	 * What the tuner hears: the note, and a strip with a needle that sits on the centre
	 * notch when it's in tune. The in-tune lamp is chartreuse, because that's a live
	 * signal; flat and sharp light copper. A held note (nothing playing) dims.
	 */
	let { compact = false }: { compact?: boolean } = $props();

	let reading = $derived(rig.tuning);
	let live = $derived(!!reading && !reading.held);
	let inTune = $derived(live && Math.abs(reading!.cents) <= IN_TUNE_CENTS);
	let flat = $derived(live && !inTune && reading!.cents < 0);
	let sharp = $derived(live && !inTune && reading!.cents > 0);
	/** The needle, 0 to 100 along the strip */
	let needle = $derived(reading ? 50 + Math.max(-50, Math.min(50, reading.cents)) : 50);

	const lamp = 'h-2.5 w-2.5 shrink-0 rounded-full transition-colors duration-100';
	const lampOff = 'bg-surface-300 dark:bg-surface-600';
	const lampCopper = 'bg-accent-500 shadow-glow-accent dark:bg-accent-hot';
</script>

<div data-testid="tuner-readout" class="min-w-0">
	<p class="sr-only">{reading ? describeTuning(reading) : 'Play a string'}</p>
	<div
		aria-hidden="true"
		class="transition-opacity duration-150 {reading?.held ? 'opacity-50' : ''}"
	>
		<div class="flex items-center justify-center gap-5">
			<span class="flex items-center gap-1.5 text-sm text-surface-500 dark:text-surface-300">
				<span class="{lamp} {flat ? lampCopper : lampOff}"></span>
				♭
			</span>
			<span
				data-testid="tuner-note"
				class="min-w-[2.5ch] text-center font-display leading-none font-bold text-surface-900 dark:text-surface-100 {compact
					? 'text-4xl'
					: 'text-5xl'}"
			>
				{#if reading}{formatNote(reading.name)}<sub
						class="ml-0.5 align-baseline text-base font-medium text-surface-500 dark:text-surface-300"
						>{reading.octave}</sub
					>{:else}–{/if}
			</span>
			<span class="flex items-center gap-1.5 text-sm text-surface-500 dark:text-surface-300">
				♯
				<span class="{lamp} {sharp ? lampCopper : lampOff}"></span>
			</span>
		</div>

		<!-- -50 to +50 cents, with ticks at every 10 and the notch in the middle -->
		<div
			class="relative mt-3 h-7 rounded-md border border-surface-300 bg-surface-100 dark:border-surface-600 dark:bg-surface-900"
		>
			{#each [10, 20, 30, 40, 60, 70, 80, 90] as tick (tick)}
				<span
					class="absolute top-2 bottom-2 w-px bg-surface-300 dark:bg-surface-600"
					style:left="{tick}%"
				></span>
			{/each}
			<span
				class="absolute top-0.5 bottom-0.5 left-1/2 w-0.5 -translate-x-1/2 rounded-full {inTune
					? 'bg-neon-600 shadow-glow-neon dark:bg-neon-400'
					: 'bg-surface-400 dark:bg-surface-500'}"
			></span>
			{#if reading}
				<span
					class="absolute top-1 bottom-1 w-1.5 -translate-x-1/2 rounded-full transition-[left] duration-100 motion-reduce:transition-none {inTune
						? 'bg-neon-600 dark:bg-neon-400'
						: 'bg-accent-500 dark:bg-accent-hot'}"
					style:left="{needle}%"
				></span>
			{/if}
		</div>

		<p
			class="mt-2 flex items-center justify-between text-xs text-surface-500 dark:text-surface-300"
		>
			<span data-testid="tuner-cents">
				{#if reading}<Digits value={formatCents(reading.cents)} /> cents{:else}Play a string{/if}
			</span>
			{#if reading}
				<span><Digits value={reading.hz.toFixed(1)} /> Hz</span>
			{/if}
		</p>
	</div>
</div>
