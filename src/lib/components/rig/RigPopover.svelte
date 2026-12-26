<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A panel that opens off a button in the Rig page's window: the input, the saved rigs,
	 * a file menu. The browser's own popover, so it sits over everything, closes on Esc or
	 * a press outside, and hands focus back. The button opens it with `popovertarget={id}`.
	 * It goes under its button, or over it when there's more room there.
	 */
	let {
		id,
		label,
		width = 320,
		align = 'start',
		onclose,
		children
	}: {
		id: string;
		label: string;
		width?: number;
		align?: 'start' | 'center' | 'end';
		onclose?: () => void;
		children: Snippet;
	} = $props();

	const GAP = 6;
	const EDGE = 12;

	let panel: HTMLElement | undefined = $state();
	let isOpen = $state(false);
	let place = $state('');

	export function show() {
		if (panel?.isConnected && !panel.matches(':popover-open')) panel.showPopover();
	}

	export function hide() {
		if (panel?.matches(':popover-open')) panel.hidePopover();
	}

	function position() {
		const button = document.querySelector(`[popovertarget="${id}"]`)?.getBoundingClientRect();
		if (!button) return;
		const wide = Math.min(width, window.innerWidth - EDGE * 2);
		const wanted =
			align === 'start'
				? button.left
				: align === 'end'
					? button.right - wide
					: button.left + (button.width - wide) / 2;
		const left = Math.max(EDGE, Math.min(window.innerWidth - EDGE - wide, wanted));
		const under = window.innerHeight - button.bottom;
		const vertical =
			under >= button.top
				? `top: ${button.bottom + GAP}px; max-height: ${under - GAP - EDGE}px`
				: `bottom: ${window.innerHeight - button.top + GAP}px; max-height: ${button.top - GAP - EDGE}px`;
		place = `left: ${left}px; width: ${wide}px; ${vertical}`;
	}
</script>

<!-- The page scrolls inside main, and a scroll there only comes this way on the way down -->
<svelte:window
	onscrollcapture={() => {
		if (isOpen) position();
	}}
	onresize={() => {
		if (isOpen) position();
	}}
/>

<div
	bind:this={panel}
	{id}
	popover="auto"
	role="group"
	aria-label={label}
	onbeforetoggle={(e) => {
		if (e.newState === 'open') position();
	}}
	ontoggle={(e) => {
		isOpen = e.newState === 'open';
		if (!isOpen) onclose?.();
	}}
	style={place}
	class="fixed inset-auto m-0 overflow-y-auto rounded-xl border border-white/12 bg-fab-chrome p-3 text-fab-text shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
>
	{@render children()}
</div>
