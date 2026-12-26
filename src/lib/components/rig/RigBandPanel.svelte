<script lang="ts">
	import { fade } from 'svelte/transition';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { formatDb } from '#lib/utils/rigFormat.js';
	import { fabIcon } from './fab.js';
	import RigCutKnob from './RigCutKnob.svelte';
	import RigKnob from './RigKnob.svelte';
	import {
		BAND_DB,
		bandDb,
		bandHz,
		BANDS,
		isCut,
		resetBand,
		setBandDb,
		type ScopeBand
	} from './scopeBands.js';

	/** The knob for the band picked on the display, floating over its foot */
	let {
		band,
		bands,
		onselect
	}: { band: ScopeBand; bands: ScopeBand[]; onselect: (band: ScopeBand | null) => void } = $props();

	let info = $derived(BANDS[band]);

	function step(by: number) {
		onselect(bands[(bands.indexOf(band) + by + bands.length) % bands.length]);
	}

	function hertz(hz: number): string {
		return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
	}
</script>

{#snippet icon(label: string, path: string, onclick: () => void)}
	<button type="button" class="{fabIcon} h-6.5 w-6.5" aria-label={label} title={label} {onclick}>
		<svg
			class="h-3 w-3"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.8"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d={path} />
		</svg>
	</button>
{/snippet}

<div
	role="group"
	aria-label="{info.title} band"
	transition:fade={{ duration: 120 }}
	class="absolute bottom-8 left-1/2 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-4 rounded-xl border border-white/10 bg-linear-to-b from-fab-high to-fab-chrome px-4 pt-3 pb-2 shadow-[0_6px_28px_rgba(0,0,0,0.55)]"
>
	<!-- The band's colour along the top edge -->
	<span
		class="absolute -top-px left-1/2 h-0.5 w-22 -translate-x-1/2 rounded-full"
		style:background-color={info.color}
		style:box-shadow="0 0 10px {info.color}"
		aria-hidden="true"
	></span>
	<div class="w-32 min-w-0">
		<p class="flex items-center gap-2 text-sm font-medium text-fab-text">
			<span
				class="h-2 w-2 shrink-0 rounded-full"
				style:background-color={info.color}
				aria-hidden="true"
			></span>
			{info.title}
		</p>
		<p class="mt-0.5 text-xs text-fab-soft">
			{info.shape}{isCut(band) ? '' : ` at ${hertz(bandHz(band))}`}
		</p>
		{#if !isCut(band) && !rig.setup.toneOn}
			<p class="text-xs text-fab-orange">EQ is off</p>
		{/if}
	</div>

	{#if isCut(band)}
		{@const cut = band}
		<RigCutKnob band={cut} label="Freq" name="{info.title} frequency" size={54} />
	{:else}
		{@const tone = band}
		<RigKnob
			value={bandDb(tone)}
			min={-BAND_DB}
			max={BAND_DB}
			step={0.5}
			reset={0}
			label="Gain"
			name="{info.title} band gain"
			tint={info.color}
			fill="middle"
			size={54}
			format={formatDb}
			onchange={(v) => setBandDb(tone, v)}
		/>
	{/if}

	<div class="flex gap-1.5">
		{@render icon('Previous band', 'm15 18-6-6 6-6', () => step(-1))}
		{@render icon('Next band', 'm9 18 6-6-6-6', () => step(1))}
		{@render icon(
			isCut(band) ? 'Turn this filter off' : 'Set this band flat',
			'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
			() => resetBand(band)
		)}
		{@render icon('Close', 'M18 6 6 18M6 6l12 12', () => onselect(null))}
	</div>
</div>
