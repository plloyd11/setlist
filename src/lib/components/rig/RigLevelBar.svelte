<script lang="ts">
	import { formatMeter, meterPercent } from '#lib/utils/rigFormat.js';

	/**
	 * A level meter of fine lines that climbs with the sound: green while there's room,
	 * yellow near the top, red where it would clip. It's a picture, so it's hidden from
	 * screen readers; `data-reading` is the level in words, for the tests.
	 */
	let { db, live }: { db: number; live: boolean } = $props();

	let percent = $derived(live ? meterPercent(db) : 0);
	const at = (level: number) => `${meterPercent(level)}%`;
	const COLORS = [
		`var(--color-fab-green) 0 ${at(-20)}`,
		`var(--color-fab-yellow) ${at(-20)} ${at(-9)}`,
		`var(--color-fab-orange) ${at(-9)} ${at(-3)}`,
		`var(--color-fab-red) ${at(-3)} 100%`
	].join(', ');
</script>

<div
	aria-hidden="true"
	data-reading={formatMeter(db, live)}
	class="lines relative h-full w-full bg-white/8"
>
	<div
		class="absolute inset-0"
		style:background="linear-gradient(to top, {COLORS})"
		style:clip-path="inset({100 - percent}% 0 0 0)"
	></div>
</div>

<style>
	.lines {
		mask-image: repeating-linear-gradient(to top, #000 0 2px, transparent 2px 3px);
	}
</style>
