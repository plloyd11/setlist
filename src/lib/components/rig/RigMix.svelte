<script lang="ts">
	import { rig } from '#lib/utils/rig.svelte.js';
	import { formatBlend } from '#lib/utils/rigFormat.js';
	import { fabLabel } from './fab.js';

	/** The mix between two IRs: all the first at the left, all the second at the right */
	let { enabled }: { enabled: boolean } = $props();

	let value = $derived(rig.setup.irBlend);
	/** Kept clear at each end, so the thumb stays on the track */
	const INSET = 8;
	let track: HTMLElement | undefined = $state();
	let dragging = false;

	function commit(next: number) {
		const clean = Math.min(1, Math.max(0, Math.round(next * 100) / 100));
		if (clean !== value) rig.setIrBlend(clean);
	}

	function follow(e: PointerEvent) {
		if (!track) return;
		const box = track.getBoundingClientRect();
		commit((e.clientX - box.left - INSET) / (box.width - INSET * 2));
	}

	function keydown(e: KeyboardEvent) {
		if (!enabled) return;
		if (e.key === 'ArrowUp' || e.key === 'ArrowRight') commit(value + 0.05);
		else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') commit(value - 0.05);
		else if (e.key === 'Home') commit(0);
		else if (e.key === 'End') commit(1);
		else return;
		e.preventDefault();
	}
</script>

<div
	class={enabled ? '' : 'opacity-50'}
	title={enabled
		? 'How much of each IR is heard. Double-click for an even mix.'
		: 'Choose a second IR to mix the two.'}
>
	<div
		bind:this={track}
		role="slider"
		tabindex={enabled ? 0 : -1}
		aria-label="Mix"
		aria-valuemin={0}
		aria-valuemax={1}
		aria-valuenow={value}
		aria-valuetext={enabled ? formatBlend(value) : 'Off'}
		aria-disabled={!enabled}
		onpointerdown={(e) => {
			if (!enabled || e.button !== 0) return;
			dragging = true;
			e.currentTarget.setPointerCapture(e.pointerId);
			follow(e);
		}}
		onpointermove={(e) => {
			if (dragging) follow(e);
		}}
		onpointerup={() => (dragging = false)}
		onpointercancel={() => (dragging = false)}
		ondblclick={() => {
			if (enabled) commit(0.5);
		}}
		onkeydown={keydown}
		class="focus-live relative h-6 touch-none rounded-sm {enabled ? 'cursor-ew-resize' : ''}"
	>
		<div class="absolute inset-x-0 top-2.5 h-1 rounded-full bg-white/10"></div>
		<div class="absolute inset-y-0" style:left="{INSET}px" style:right="{INSET}px">
			<!-- Lit from the middle to the thumb: how far the mix leans -->
			<div
				class="absolute top-2.5 h-1 rounded-full bg-fab-teal/90"
				style:left="{Math.min(value, 0.5) * 100}%"
				style:width="{Math.abs(value - 0.5) * 100}%"
			></div>
			<div class="absolute top-1.5 left-1/2 h-3 w-px bg-white/30"></div>
			<div
				class="absolute top-0.5 h-5 w-2.5 -translate-x-1/2 rounded-[3px] bg-linear-to-b from-[#eceef3] to-[#9ea3b0] shadow-[0_1px_3px_rgba(0,0,0,0.6)]"
				style:left="{value * 100}%"
			></div>
		</div>
	</div>
	<div class="mt-1 flex items-center justify-between {fabLabel} text-fab-muted" aria-hidden="true">
		<span>1</span>
		<span class="text-xs font-medium tracking-normal text-fab-soft normal-case">
			{enabled ? formatBlend(value) : 'One IR'}
		</span>
		<span>2</span>
	</div>
</div>
