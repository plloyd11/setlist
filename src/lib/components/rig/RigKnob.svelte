<script lang="ts">
	import { fabLabel } from './fab.js';

	/**
	 * A knob on the Rig page's window: a dark cap with a white pointer, and a ring round
	 * it that fills in the knob's colour. Drag up or right to turn it, hold Shift to turn
	 * it finely, double-click to put it back. No wheel: the page scrolls to the library.
	 */
	let {
		value,
		min = 0,
		max = 1,
		step = 0.05,
		keyStep = step,
		reset,
		label,
		name = label,
		tint = 'var(--color-fab-yellow)',
		fill = 'start',
		size = 42,
		format = (v: number) => String(v),
		disabled = false,
		dimmed = false,
		title,
		onchange
	}: {
		value: number;
		min?: number;
		max?: number;
		step?: number;
		/** How far an arrow key turns it, when that's more than the smallest step */
		keyStep?: number;
		/** Where a double-click puts it */
		reset?: number;
		label: string;
		/** For screen readers, where two knobs share a label */
		name?: string;
		tint?: string;
		/**
		 * Where the ring fills from: the middle for a knob that's flat at twelve o'clock,
		 * the end for one that does nothing turned all the way up
		 */
		fill?: 'start' | 'middle' | 'end';
		size?: number;
		format?: (v: number) => string;
		disabled?: boolean;
		/** Not heard just now, but turning it will change that */
		dimmed?: boolean;
		title?: string;
		onchange: (v: number) => void;
	} = $props();

	const uid = $props.id();

	/** Seven o'clock round to five o'clock */
	const SWEEP = 270;
	const RING = 18.2;
	const LENGTH = 2 * Math.PI * RING;

	let fraction = $derived(Math.min(1, Math.max(0, (value - min) / (max - min))));
	let angle = $derived(-SWEEP / 2 + SWEEP * fraction);
	let origin = $derived({ start: -SWEEP / 2, middle: 0, end: SWEEP / 2 }[fill]);
	let arcFrom = $derived(Math.min(origin, angle));
	let arcSweep = $derived(Math.abs(angle - origin));

	function commit(raw: number) {
		// The ends are reached exactly, wherever the steps fall. Between them it's rounded
		// again, so 0.1 + 0.2 doesn't end up in a saved rig.
		const stepped = Number((Math.round(raw / step) * step).toFixed(4));
		const next = raw <= min ? min : raw >= max ? max : Math.min(max, Math.max(min, stepped));
		if (next !== value) onchange(next);
	}

	let drag: { x: number; y: number; from: number } | null = null;

	function pointerdown(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (disabled || e.button !== 0) return;
		drag = { x: e.clientX, y: e.clientY, from: value };
		e.currentTarget.setPointerCapture(e.pointerId);
	}

	function pointermove(e: PointerEvent) {
		if (!drag) return;
		const moved = (e.clientX - drag.x - (e.clientY - drag.y)) / (e.shiftKey ? 850 : 170);
		commit(drag.from + moved * (max - min));
	}

	function keydown(e: KeyboardEvent) {
		if (disabled) return;
		const steps: Record<string, number> = {
			ArrowUp: 1,
			ArrowRight: 1,
			ArrowDown: -1,
			ArrowLeft: -1,
			PageUp: 5,
			PageDown: -5
		};
		if (e.key in steps) commit(value + steps[e.key] * keyStep);
		else if (e.key === 'Home') commit(min);
		else if (e.key === 'End') commit(max);
		else return;
		e.preventDefault();
	}
</script>

<div
	class="group flex min-w-14 flex-col items-center gap-0.5 {disabled || dimmed ? 'opacity-45' : ''}"
	{title}
>
	<div
		role="slider"
		tabindex={disabled ? -1 : 0}
		aria-label={name}
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuenow={Math.round(value * 100) / 100}
		aria-valuetext={format(value)}
		aria-disabled={disabled}
		onpointerdown={pointerdown}
		onpointermove={pointermove}
		onpointerup={() => (drag = null)}
		onpointercancel={() => (drag = null)}
		ondblclick={() => {
			if (!disabled && reset !== undefined) commit(reset);
		}}
		onkeydown={keydown}
		class="focus-live touch-none rounded-full select-none {disabled
			? 'cursor-default'
			: 'cursor-ns-resize'}"
		style:width="{size}px"
		style:height="{size}px"
	>
		<svg viewBox="0 0 40 40" class="block h-full w-full overflow-visible" aria-hidden="true">
			<defs>
				<linearGradient id="{uid}-cap" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#454959" />
					<stop offset="1" stop-color="#191b23" />
				</linearGradient>
				<linearGradient id="{uid}-edge" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#fff" stop-opacity="0.24" />
					<stop offset="0.5" stop-color="#fff" stop-opacity="0" />
				</linearGradient>
			</defs>
			<!-- A circle's dashes start at three o'clock: a quarter turn back is the top -->
			<g fill="none" stroke-width="2.6" stroke-linecap="round">
				<circle
					cx="20"
					cy="20"
					r={RING}
					stroke="#fff"
					stroke-opacity="0.1"
					stroke-dasharray="{(LENGTH * SWEEP) / 360} {LENGTH}"
					transform="rotate({-90 - SWEEP / 2} 20 20)"
				/>
				{#if arcSweep > 0.5}
					<circle
						cx="20"
						cy="20"
						r={RING}
						style:stroke={tint}
						stroke-dasharray="{(LENGTH * arcSweep) / 360} {LENGTH}"
						transform="rotate({arcFrom - 90} 20 20)"
					/>
				{/if}
			</g>
			<circle cx="20" cy="21.4" r="14" fill="#000" fill-opacity="0.5" />
			<circle
				cx="20"
				cy="20"
				r="14"
				fill="url(#{uid}-cap)"
				stroke="#000"
				stroke-opacity="0.65"
				class="transition-[filter] duration-150 group-hover:brightness-125"
			/>
			<circle cx="20" cy="20" r="13" fill="none" stroke="url(#{uid}-edge)" />
			<path
				d="M20 14.8V8"
				stroke="#fff"
				stroke-opacity="0.95"
				stroke-width="2.3"
				stroke-linecap="round"
				transform="rotate({angle} 20 20)"
			/>
		</svg>
	</div>
	<span class="{fabLabel} mt-1 text-fab-soft group-hover:text-fab-text" aria-hidden="true">
		{label}
	</span>
	<span
		class="text-xs leading-tight font-medium whitespace-nowrap text-fab-muted group-hover:text-fab-text"
		aria-hidden="true"
	>
		{format(value)}
	</span>
</div>
