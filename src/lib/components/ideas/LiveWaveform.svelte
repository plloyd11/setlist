<script lang="ts">
	import { LIVE_SLICE_SECONDS } from '#lib/utils/livePeaks.js';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import { normalizeGain } from '#lib/utils/takes.js';
	import { themeColor } from '#lib/utils/themeColor.js';

	/**
	 * The take drawing itself as it's played, the way a DAW draws a clip while it
	 * records: time runs left to right, and once the lane is full it scrolls under a
	 * record head held at the right edge. Bars are drawn as the finished player draws
	 * them, and scaled as the take will be kept (normalized, takes.ts), so the picture
	 * doesn't jump when the take lands.
	 *
	 * It reads the recorder's live peaks once a frame, only while there's a take.
	 * When it stops, the last frame stays.
	 */
	let { height = 88 }: { height?: number } = $props();

	const BAR = 2;
	const STEP = BAR + 1;
	/** Room ahead of the head once the lane has filled */
	const LEAD = 12;
	const SLICES_PER_SECOND = Math.round(1 / LIVE_SLICE_SECONDS);

	let canvas: HTMLCanvasElement | undefined = $state();
	let width = $state(0);

	let live = $derived(recorder.phase === 'recording' || recorder.phase === 'keeping');

	$effect(() => {
		if (!live || !canvas || width === 0) return;
		const target = canvas;
		const context = target.getContext('2d');
		if (!context) return;

		const colors = {
			wave: themeColor('--color-accent-500', '#8a6a4f'),
			head: themeColor('--focus-live-color', '#bbc92a'),
			grid: themeColor('--color-surface-400', '#5a7190')
		};
		const ratio = window.devicePixelRatio || 1;
		target.width = Math.round(width * ratio);
		target.height = Math.round(height * ratio);
		context.setTransform(ratio, 0, 0, ratio, 0, 0);

		// The picture's scale eases to the take's: a sudden loud hit shrinks what came
		// before over a few frames, not in one
		let gain = 0;
		let frame = 0;
		const draw = () => {
			const peaks = recorder.live;
			if (peaks) {
				const aim = normalizeGain(peaks.runningPeak);
				gain = gain === 0 ? aim : gain + (aim - gain) * 0.2;
				paint(context, peaks.peaks, peaks.partial, gain, colors);
			}
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	});

	function paint(
		context: CanvasRenderingContext2D,
		peaks: number[],
		partial: number,
		gain: number,
		colors: { wave: string; head: string; grid: string }
	) {
		const middle = height / 2;
		const count = peaks.length + (partial > 0 ? 1 : 0);
		const fits = Math.max(1, Math.floor((width - LEAD) / STEP));
		const first = Math.max(0, count - fits);

		context.clearRect(0, 0, width, height);

		// The lane: a centre line, and a tick each second along the foot
		context.fillStyle = colors.grid;
		context.globalAlpha = 0.35;
		context.fillRect(0, Math.round(middle), width, 1);
		const firstTick = Math.ceil(first / SLICES_PER_SECOND) * SLICES_PER_SECOND;
		for (let slice = firstTick; (slice - first) * STEP < width; slice += SLICES_PER_SECOND) {
			const x = (slice - first) * STEP;
			const tall = slice % (SLICES_PER_SECOND * 5) === 0;
			context.fillRect(x, height - (tall ? 8 : 4), 1, tall ? 8 : 4);
		}
		context.globalAlpha = 1;

		context.fillStyle = colors.wave;
		for (let slice = first; slice < count; slice++) {
			const raw = slice < peaks.length ? peaks[slice] : partial;
			const level = Math.min(1, raw * gain);
			const half = Math.max(0.5, level * (middle - 2));
			const x = (slice - first) * STEP;
			context.beginPath();
			context.roundRect(x, middle - half, BAR, half * 2, 1);
			context.fill();
		}

		// The record head, lit: this is the live part
		context.fillStyle = colors.head;
		context.fillRect((count - first) * STEP, 0, 2, height);

		if (canvas) canvas.dataset.slices = String(count);
	}
</script>

<div bind:clientWidth={width} class="w-full" style:height="{height}px">
	<canvas
		bind:this={canvas}
		data-testid="live-waveform"
		aria-hidden="true"
		class="block h-full w-full"
		style:width="{width}px"
		style:height="{height}px"
	></canvas>
</div>
