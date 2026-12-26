<script lang="ts">
	import { HIGH_CUT, LOW_CUT, rig } from '#lib/utils/rig.svelte.js';
	import RigKnob from './RigKnob.svelte';
	import { bandReadout, BANDS, setCutHz } from './scopeBands.js';

	/**
	 * The high pass or the low pass filter's frequency. It turns evenly to the ear: an
	 * octave is the same distance anywhere on it. The ring fills with what's taken away,
	 * so a filter that's off is an empty ring.
	 */
	let {
		band,
		label,
		name,
		size,
		title
	}: {
		band: 'lowCut' | 'highCut';
		label: string;
		name?: string;
		size?: number;
		title?: string;
	} = $props();

	let range = $derived(band === 'lowCut' ? LOW_CUT : HIGH_CUT);
</script>

<RigKnob
	value={Math.log2(rig.setup[band])}
	min={Math.log2(range.min)}
	max={Math.log2(range.max)}
	step={0.02}
	keyStep={0.1}
	reset={Math.log2(band === 'lowCut' ? range.min : range.max)}
	{label}
	{name}
	{size}
	{title}
	tint={BANDS[band].color}
	fill={band === 'lowCut' ? 'start' : 'end'}
	format={() => bandReadout(band)}
	onchange={(v) => setCutHz(band, Math.pow(2, v))}
/>
