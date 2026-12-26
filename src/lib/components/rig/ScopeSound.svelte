<script lang="ts">
	import { rig } from '#lib/utils/rig.svelte.js';
	import { AXIS_HZ } from '#lib/utils/rigResponse.js';
	import { themeColor } from '#lib/utils/themeColor.js';
	import type { ScopePlot } from './scopePlot.js';

	/**
	 * The moving part of the display: the sound going to the headphones as a grey shape,
	 * and the guitar before the amp as a line. A canvas of its own, so it's the only thing
	 * redrawn as the sound moves.
	 */
	let { plot, analyzer, guitar }: { plot: ScopePlot; analyzer: boolean; guitar: boolean } =
		$props();

	let canvas: HTMLCanvasElement | undefined = $state();

	function trace(context: CanvasRenderingContext2D, y: (index: number) => number) {
		context.beginPath();
		AXIS_HZ.forEach((hz, i) => {
			if (i === 0) context.moveTo(plot.x(hz), y(i));
			else context.lineTo(plot.x(hz), y(i));
		});
	}

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!canvas || !context) return;
		const ratio = window.devicePixelRatio || 1;
		const width = Math.round(plot.width * ratio);
		const height = Math.round(plot.height * ratio);
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width;
			canvas.height = height;
		}
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		context.clearRect(0, 0, plot.width, plot.height);
		context.lineJoin = 'round';

		const levels = rig.spectrum;
		if (analyzer && levels.length === AXIS_HZ.length) {
			// Its own scale: -96 dB at the floor of the curves' room, -12 at the top
			const y = (i: number) => plot.room * (1 - Math.min(1, Math.max(0, (levels[i] + 96) / 84)));
			trace(context, y);
			context.strokeStyle = 'rgba(255, 255, 255, 0.3)';
			context.lineWidth = 1;
			context.stroke();
			context.lineTo(plot.width, plot.height);
			context.lineTo(0, plot.height);
			context.closePath();
			const fill = context.createLinearGradient(0, 0, 0, plot.height);
			fill.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
			fill.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
			context.fillStyle = fill;
			context.fill();
		}

		const curve = rig.guitarCurve;
		if (guitar && curve) {
			trace(context, (i) => plot.y(Math.max(curve[i], plot.bottom - 30)));
			context.strokeStyle = themeColor('--color-fab-pink', '#ff8fb3');
			context.lineWidth = 1.4;
			context.stroke();
		}
	});
</script>

<canvas
	bind:this={canvas}
	aria-hidden="true"
	data-testid="rig-scope-sound"
	class="pointer-events-none absolute inset-0 h-full w-full"
></canvas>
