<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import Digits from '#lib/components/ui/Digits.svelte';
	import type WaveSurfer from 'wavesurfer.js';
	import type RegionsPlugin from 'wavesurfer.js/plugins/regions';
	import type { Region } from 'wavesurfer.js/plugins/regions';
	import { formatDuration } from '#lib/utils/duration.js';
	import { MIN_LOOP_SECONDS, PRE_ROLL_SECONDS } from '#lib/utils/practicePrefs.js';
	import { themeColor } from '#lib/utils/themeColor.js';

	export interface WaveformMarker {
		id: string;
		time: number;
		label: string;
		/** The marker the playhead is currently inside — lit as a live signal */
		active?: boolean;
	}

	let {
		url,
		peaks = null,
		duration = null,
		markers = [],
		practice = false,
		media,
		transport = true,
		readout = true,
		tall = false,
		bare = false,
		height,
		lane,
		controls,
		ontimeupdate,
		onmarkerclick,
		onloaderror,
		onready,
		onfinish,
		onplaystatechange,
		onregionchange
	}: {
		url: string;
		peaks?: number[] | null;
		duration?: number | null;
		markers?: WaveformMarker[];
		/** Enables the DAW practice surface: loop region drag-selection + skip buttons */
		practice?: boolean;
		/** A media element owned by the caller, reused across player instances. iOS only
		 * lets an element play without a tap once it has played from one, so a page that
		 * advances on its own must keep the same element. Cleared on every teardown:
		 * destroy() leaves external media alone, and wavesurfer skips setting an identical
		 * URL, so the same song twice in a row would otherwise never reload. */
		media?: HTMLMediaElement;
		/** False when the caller renders its own transport: only the time readout stays */
		transport?: boolean;
		/** False when the caller shows the position itself */
		readout?: boolean;
		/** A taller waveform that zooms, for placing loop points and section edges by
		 * eye. Not on phones. */
		tall?: boolean;
		/** No frame of its own, for a caller that sets the waveform into its own panel */
		bare?: boolean;
		/** The waveform's height in px, where the usual 80 isn't the right size. `tall` wins. */
		height?: number;
		/** Drawn above the waveform at the same width, so it shares its timeline */
		lane?: Snippet;
		/** More controls at the far end of the transport row, such as a volume knob */
		controls?: Snippet;
		ontimeupdate?: (time: number) => void;
		onmarkerclick?: (id: string) => void;
		onloaderror?: () => void;
		onready?: () => void;
		onfinish?: () => void;
		onplaystatechange?: (playing: boolean) => void;
		/** Practice mode: the user dragged or resized the loop region */
		onregionchange?: (region: { start: number; end: number } | null) => void;
	} = $props();

	let container: HTMLDivElement;
	let ws: WaveSurfer | null = null;
	let regions: ReturnType<(typeof RegionsPlugin)['create']> | null = null;
	let loopRegion: Region | null = null;
	let loopEnabled = $state(false);
	let preRollOn = false;
	// Where this pass set off from, or where the playhead was last put by hand: a
	// DAW's start marker. With return-on-stop, stopping goes back to it. The loop's
	// own wraps go through jump(), so they never move it.
	let returnOnStop = false;
	let startPoint = 0;
	let lastTick = 0;
	let ready = $state(false);
	let playing = $state(false);
	let currentTime = $state(0);
	let totalDuration = $state(0);
	let lastEmitted = 0;
	// Zoom, as a multiple of "the whole file fits". Only the tall waveform zooms.
	// Stored peaks are 1500 points a file, so past about 5x the bars stop gaining
	// detail: the extra room is for placing an edge, not for reading transients.
	const MAX_ZOOM = 12;
	let zoom = $state(1);
	// What wavesurfer is showing: the lane above is drawn to the same width and
	// slid by the same scroll, so its sections stay over their audio
	let contentWidth = $state(0);
	let scrollLeft = $state(0);
	let zoomed = $derived(zoom > 1 && contentWidth > 0);

	// wavesurfer parks a seek made while the media isn't ready to play, which
	// includes the moment another seek is in flight, and then drops it when that
	// first seek reports in. So a quick second tap on "forward 5", or on a section,
	// was lost. The media element takes overlapping seeks fine: hand it the time.
	function jump(time: number) {
		if (!ws) return;
		ws.setTime(time);
		const element = ws.getMediaElement();
		if (element && element.readyState >= 1 && element.readyState < 3) {
			element.currentTime = Math.max(0, Math.min(time, element.duration || time));
		}
	}

	// Zoomed in, the view turns a page at a time, as a DAW's does. wavesurfer's own
	// following keeps the playhead centred by sliding the waveform under it a pixel at
	// a time, and bars this thin flicker when they do that, so it's switched off.
	/** How far in from the left the playhead lands, to leave some of what led up to it */
	const PAGE_LEAD = 0.1;

	function inView(time: number): boolean {
		if (!ws || !zoomed || !totalDuration) return true;
		const x = (time / totalDuration) * contentWidth - ws.getScroll();
		return x >= 0 && x <= container.clientWidth;
	}

	/** Bring a time into view, if it isn't */
	function reveal(time: number) {
		if (!ws || inView(time)) return;
		const x = (time / totalDuration) * contentWidth;
		ws.setScroll(Math.max(0, x - container.clientWidth * PAGE_LEAD));
	}

	// Armed loop = live signal (chartreuse, like the playhead cursor); a parked
	// region is just surface-toned. Tokens are hex-6, so alpha appends as hex-8.
	function regionColor(active: boolean): string {
		return active
			? themeColor('--color-neon-400', '#bbc92a') + '2e'
			: themeColor('--color-surface-400', '#5a7190') + '26';
	}

	function waveHeight(): number {
		const phone = window.matchMedia('(max-width: 767px)').matches;
		// A page with its own transport is short of room on a phone
		if (phone) return transport ? 80 : 56;
		return tall
			? Math.max(160, Math.min(360, Math.round(window.innerHeight * 0.4)))
			: (height ?? 80);
	}

	// The height can change under a live player: wavesurfer redraws in place, and
	// the loop region and playhead stay where they are
	$effect(() => {
		const big = tall;
		if (!ready) return;
		// Only `tall` and `ready` bring this back: zoomTo reads the playhead
		untrack(() => {
			ws?.setOptions({ height: waveHeight() });
			if (!big) zoomTo(1);
		});
	});

	/** Zoom to a level, keeping the point under `anchorX` (px from the left) still. */
	function zoomTo(level: number, anchorX?: number) {
		if (!ws || !ready || !totalDuration) return;
		const next = Math.min(MAX_ZOOM, Math.max(1, level));
		if (Math.abs(next - zoom) < 0.001) return;
		const width = container.clientWidth;
		const pxPerSecond = (width * zoom) / totalDuration;
		const scroll = ws.getScroll();
		let x = anchorX;
		if (x === undefined) {
			// From the keys or the buttons: hold the playhead still if it's in view
			const head = currentTime * pxPerSecond - scroll;
			x = head >= 0 && head <= width ? head : width / 2;
		}
		const time = (scroll + x) / pxPerSecond;
		const nextPxPerSecond = (width * next) / totalDuration;
		try {
			// 0 hands the width back to "fill the container"
			ws.zoom(next === 1 ? 0 : nextPxPerSecond);
		} catch {
			return;
		}
		zoom = next;
		ws.setScroll(Math.max(0, time * nextPxPerSecond - x));
	}

	export function zoomBy(factor: number) {
		if (tall) zoomTo(zoom * factor);
	}

	export function zoomFit() {
		zoomTo(1);
	}

	// Wheel over the tall waveform zooms around the pointer. A sideways swipe is left
	// alone, so it scrolls. Svelte's onwheel is passive, and this has to preventDefault.
	$effect(() => {
		if (!practice) return;
		const target = container;
		const onwheel = (e: WheelEvent) => {
			if (!tall || !ready) return;
			const pinch = e.ctrlKey || e.metaKey;
			if (!pinch && Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
			e.preventDefault();
			const x = e.clientX - target.getBoundingClientRect().left;
			zoomTo(zoom * Math.exp(-e.deltaY * (pinch ? 0.01 : 0.002)), x);
		};
		target.addEventListener('wheel', onwheel, { passive: false });
		return () => target.removeEventListener('wheel', onwheel);
	});

	function loopJumpTarget(): number {
		if (!loopRegion) return 0;
		return Math.max(0, loopRegion.start - (preRollOn ? PRE_ROLL_SECONDS : 0));
	}

	// Recreate the player whenever the audio source changes (version switch).
	// $effect only runs client-side, and wavesurfer.js is imported dynamically —
	// a top-level import would break SSR.
	$effect(() => {
		const sourceUrl = url;
		const sourcePeaks = peaks;
		const sourceDuration = duration;

		ready = false;
		playing = false;
		currentTime = 0;
		startPoint = 0;
		zoom = 1;
		contentWidth = 0;
		scrollLeft = 0;
		totalDuration = sourceDuration ?? 0;

		let cancelled = false;
		let instance: WaveSurfer | null = null;
		let disableDragSelection: (() => void) | null = null;

		(async () => {
			const [{ default: WaveSurferCtor }, regionsModule] = await Promise.all([
				import('wavesurfer.js'),
				practice ? import('wavesurfer.js/plugins/regions') : Promise.resolve(null)
			]);
			if (cancelled) return;

			instance = WaveSurferCtor.create({
				container,
				media,
				url: sourceUrl,
				// Stored peaks + duration let wavesurfer render immediately and
				// stream playback via media element instead of downloading and
				// decoding the whole file.
				peaks: sourcePeaks ? [sourcePeaks] : undefined,
				duration: sourceDuration ?? undefined,
				height: waveHeight(),
				autoScroll: false,
				autoCenter: false,
				normalize: true,
				barWidth: 2,
				barGap: 1,
				barRadius: 2,
				waveColor: themeColor('--color-surface-400', '#5a7190'),
				progressColor: themeColor('--color-accent-500', '#8a6a4f'),
				cursorColor: themeColor('--color-neon-400', '#bbc92a')
			});
			ws = instance;

			if (regionsModule) {
				regions = instance.registerPlugin(regionsModule.default.create());
				// 3px threshold: plain clicks still fall through to click-to-seek
				disableDragSelection = regions.enableDragSelection(
					{ color: regionColor(loopEnabled), minLength: MIN_LOOP_SECONDS },
					3
				);
				regions.on('region-created', (region) => {
					// Single-region rule: the newest drag wins
					regions?.getRegions().forEach((r) => {
						if (r !== region) r.remove();
					});
					loopRegion = region;
					region.setOptions({ color: regionColor(loopEnabled) });
					onregionchange?.({ start: region.start, end: region.end });
				});
				regions.on('region-updated', (region) => {
					onregionchange?.({ start: region.start, end: region.end });
				});
			}

			const syncView = () => {
				if (!instance) return;
				contentWidth = instance.getWrapper().scrollWidth;
				scrollLeft = instance.getScroll();
			};
			// A click on the waveform puts the playhead somewhere by hand
			instance.on('interaction', (t: number) => {
				startPoint = t;
			});
			instance.on('scroll', syncView);
			instance.on('zoom', syncView);
			instance.on('redrawcomplete', syncView);

			instance.on('ready', (d: number) => {
				ready = true;
				if (d > 0) totalDuration = d;
				onready?.();
			});
			instance.on('play', () => {
				playing = true;
				onplaystatechange?.(true);
			});
			instance.on('pause', () => {
				playing = false;
				onplaystatechange?.(false);
			});
			instance.on('finish', () => {
				// An armed loop always wins. A B point at the end of the file can hit the
				// media 'ended' event before the tick check below, and a seek past B plays
				// on to the end: either way, re-trap instead of stopping.
				if (loopEnabled && loopRegion) {
					jump(loopJumpTarget());
					void instance?.play().catch(() => {});
					return;
				}
				playing = false;
				// Running off the end is a stop like any other
				if (returnOnStop) seekTo(startPoint);
				onfinish?.();
			});
			instance.on('timeupdate', (t: number) => {
				// Loop engine: jump back only on a *natural* crossing of B (previous
				// tick before B, forward delta of ~one frame) — user seeks past B are
				// left alone and re-trap on the next pass
				if (
					loopEnabled &&
					loopRegion &&
					playing &&
					t >= loopRegion.end &&
					lastTick < loopRegion.end &&
					t - lastTick < 0.35
				) {
					// Reports in through here itself, so the page is turned from A, not from B
					jump(loopJumpTarget());
				} else if (inView(lastTick)) {
					// Turn the page when the playhead runs off it. If it wasn't on it to begin
					// with, the view was moved by hand to look at something else: leave it there.
					reveal(t);
				}
				lastTick = t;
				currentTime = t;
				// Throttle to ~4/sec for the comment-list highlight
				if (Math.abs(t - lastEmitted) >= 0.25) {
					lastEmitted = t;
					ontimeupdate?.(t);
				}
			});
			instance.on('error', () => {
				// Most common cause: signed URL expired mid-session
				onloaderror?.();
			});
		})();

		return () => {
			cancelled = true;
			disableDragSelection?.();
			instance?.destroy();
			if (media) {
				media.pause();
				media.removeAttribute('src');
				media.load();
			}
			ws = null;
			regions = null;
			loopRegion = null;
		};
	});

	export function seekTo(time: number) {
		jump(time);
		startPoint = time;
		currentTime = time;
		reveal(time);
		ontimeupdate?.(time);
	}

	// DAW semantics: pre-roll plays on every transport start into the armed
	// loop, not just on the wrap — pressing play inside the region rewinds to
	// the lead-in so your hands are ready when the section hits.
	function applyPreRollOnPlayStart() {
		if (
			!playing &&
			loopEnabled &&
			preRollOn &&
			loopRegion &&
			currentTime >= loopRegion.start &&
			currentTime <= loopRegion.end
		) {
			jump(loopJumpTarget());
		}
	}

	/**
	 * Start, or stop. A stop either stays where it is or goes back to where the pass
	 * started (see setReturnOnStop); `other` asks for whichever one isn't set.
	 */
	export function playPause(other = false) {
		if (ws?.isPlaying()) {
			ws.pause();
			if (returnOnStop !== other) seekTo(startPoint);
			return;
		}
		// Before the pre-roll: the lead-in is on the way to this point, not the point
		startPoint = currentTime;
		applyPreRollOnPlayStart();
		reveal(currentTime);
		void ws?.playPause();
	}

	/** Returns false when playback was blocked (browser autoplay policy). */
	export async function play(): Promise<boolean> {
		try {
			if (!ws?.isPlaying()) startPoint = currentTime;
			applyPreRollOnPlayStart();
			reveal(currentTime);
			await ws?.play();
			return true;
		} catch {
			return false;
		}
	}

	export function pause() {
		ws?.pause();
	}

	export function getCurrentTime(): number {
		return currentTime;
	}

	/** The media's own position, fresh every frame: for a tab cursor following along */
	export function getTime(): number {
		return ws?.getCurrentTime() ?? currentTime;
	}

	export function isPlaying(): boolean {
		return ws?.isPlaying() ?? false;
	}

	export function getDuration(): number {
		return totalDuration;
	}

	export function setVolume(v: number) {
		ws?.setVolume(Math.min(1, Math.max(0, v)));
	}

	export function setPlaybackRate(rate: number) {
		// preservePitch always — slowing down for practice must stay in key
		ws?.setPlaybackRate(rate, true);
	}

	/** Create, move, or remove the single practice loop region. */
	export function setLoop(range: { start: number; end: number } | null) {
		if (!regions) return;
		if (!range) {
			loopRegion?.remove();
			loopRegion = null;
			return;
		}
		const end = Math.min(range.end, totalDuration || range.end);
		const start = Math.max(0, Math.min(range.start, end - MIN_LOOP_SECONDS));
		if (loopRegion) {
			loopRegion.setOptions({ start, end });
		} else {
			// Triggers region-created, which stores the ref and echoes onregionchange
			regions.addRegion({
				start,
				end,
				color: regionColor(loopEnabled),
				minLength: MIN_LOOP_SECONDS
			});
		}
	}

	export function setLoopEnabled(enabled: boolean) {
		loopEnabled = enabled;
		loopRegion?.setOptions({ color: regionColor(enabled) });
		// Arming from outside the region jumps in — "L" means "trap me in the loop"
		if (enabled && loopRegion && (currentTime < loopRegion.start || currentTime > loopRegion.end)) {
			seekTo(loopJumpTarget());
		}
	}

	/** To the top of the loop, lead-in included: for jumping between sections */
	export function seekToLoopStart() {
		if (loopRegion) seekTo(loopJumpTarget());
	}

	export function setPreRoll(enabled: boolean) {
		preRollOn = enabled;
	}

	/** Practice: a stop sends the playhead back to where the pass started */
	export function setReturnOnStop(enabled: boolean) {
		returnOnStop = enabled;
	}

	// Keyboard seek for the slider — wavesurfer's canvas is click-only
	function handleSeekKeydown(e: KeyboardEvent) {
		if (!ready) return;
		let next: number | null = null;
		switch (e.key) {
			case 'ArrowRight':
			case 'ArrowUp':
				next = Math.min(currentTime + 5, totalDuration);
				break;
			case 'ArrowLeft':
			case 'ArrowDown':
				next = Math.max(currentTime - 5, 0);
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = totalDuration;
				break;
			case ' ':
			case 'Enter':
				e.preventDefault();
				if (!e.repeat) playPause(e.shiftKey);
				return;
		}
		if (next !== null) {
			e.preventDefault();
			seekTo(next);
		}
	}

	const zoomKey =
		'focus-live flex h-8 w-8 items-center justify-center rounded-lg border border-surface-300 text-base leading-none text-surface-700 hover:border-accent-400 hover:text-accent-600 disabled:opacity-40 dark:border-surface-600 dark:text-surface-200 dark:hover:border-accent-600 dark:hover:text-accent-400';

	// Deterministic pseudo-waveform for the loading skeleton (stable across SSR/hydration)
	const skeletonBars = Array.from({ length: 48 }, (_, i) => 20 + 55 * Math.abs(Math.sin(i * 1.7)));
</script>

<div
	class={bare
		? ''
		: `rounded-xl border border-surface-200 bg-surface-50 dark:border-surface-800 dark:bg-surface-900 ${
				transport ? 'p-4' : 'p-2 md:p-4'
			}`}
>
	{#if lane}
		<div class="lane-clip">
			<div
				style="width: {zoomed ? `${contentWidth}px` : '100%'}; transform: translateX({zoomed
					? -scrollLeft
					: 0}px)"
			>
				{@render lane()}
			</div>
		</div>
	{/if}

	<!-- Waveform + comment markers -->
	<div class="relative">
		<!-- Click-to-seek is wavesurfer's; arrow keys + Space come from the slider role -->
		<div
			bind:this={container}
			role="slider"
			tabindex="0"
			aria-label="Seek"
			aria-valuemin={0}
			aria-valuemax={Math.round(totalDuration)}
			aria-valuenow={Math.round(currentTime)}
			aria-valuetext="{formatDuration(Math.round(currentTime))} of {formatDuration(
				Math.round(totalDuration)
			)}"
			onkeydown={handleSeekKeydown}
			style={height ? `--wave-h: ${height}px` : undefined}
			class="focus-live waveform-region-host rounded {height
				? 'min-h-14 md:min-h-(--wave-h)'
				: transport
					? 'min-h-[80px]'
					: 'min-h-14 md:min-h-[80px]'} {loopEnabled ? 'loop-active' : ''}"
		></div>

		{#if totalDuration > 0}
			{#each markers as marker (marker.id)}
				<!-- 44px hit area around a 10px dot — the dot is the lamp, the button is the target -->
				<button
					type="button"
					class="focus-live group absolute -bottom-5 z-10 flex h-11 w-11 -translate-x-1/2 items-center justify-center"
					style="left: {Math.min((marker.time / totalDuration) * 100, 100)}%"
					title="{formatDuration(Math.round(marker.time))}: {marker.label}"
					aria-label="Comment at {formatDuration(Math.round(marker.time))}: {marker.label}"
					onclick={() => {
						seekTo(marker.time);
						onmarkerclick?.(marker.id);
					}}
				>
					<span
						class="block h-2.5 w-2.5 rounded-full ring-2 ring-surface-50 transition-transform group-hover:scale-125 motion-reduce:transition-none dark:ring-surface-900
							{marker.active
							? 'scale-125 bg-neon-600 shadow-glow-neon dark:bg-neon-400'
							: 'bg-accent-500 dark:bg-accent-400'}"
					></span>
				</button>
			{/each}
		{/if}

		{#if !ready}
			<div
				class="absolute inset-0 flex animate-pulse items-end justify-center gap-[3px] overflow-hidden rounded bg-surface-50/70 px-2 motion-reduce:animate-none dark:bg-surface-900/70"
				aria-hidden="true"
			>
				{#each skeletonBars as height, i (i)}
					<span
						class="w-[2px] rounded-full bg-surface-300 dark:bg-surface-600"
						style="height: {height}%"
					></span>
				{/each}
			</div>
		{/if}
	</div>

	{#if practice && tall}
		<!-- Zoom: wider screens only, like the tall waveform itself -->
		<div class="mt-2 hidden items-center justify-between gap-3 md:flex">
			<p class="text-xs text-surface-500 dark:text-surface-300">
				Scroll to zoom. Drag across the waveform to set a loop.
			</p>
			<div class="flex items-center gap-1">
				<button
					type="button"
					onclick={() => zoomBy(1 / 1.5)}
					disabled={!ready || zoom <= 1}
					aria-label="Zoom out"
					title="Zoom out (-)"
					class={zoomKey}
				>
					&minus;
				</button>
				<button
					type="button"
					onclick={zoomFit}
					disabled={!ready || zoom <= 1}
					aria-label="Zoom to fit"
					title="Fit the whole song (0)"
					class="{zoomKey} w-auto min-w-12 px-2 text-xs font-medium"
				>
					<span data-testid="zoom-level">{zoom <= 1 ? 'Fit' : `${zoom.toFixed(1)}×`}</span>
				</button>
				<button
					type="button"
					onclick={() => zoomBy(1.5)}
					disabled={!ready || zoom >= MAX_ZOOM}
					aria-label="Zoom in"
					title="Zoom in (+)"
					class={zoomKey}
				>
					+
				</button>
			</div>
		</div>
	{/if}

	<!-- Transport -->
	{#if transport || readout}
		<div class="flex items-center gap-3 {transport ? 'mt-3' : 'mt-1 md:mt-2'}">
			{#if practice && transport}
				<button
					type="button"
					onclick={() => seekTo(Math.max(0, currentTime - 5))}
					disabled={!ready}
					class="focus-live flex h-11 w-11 items-center justify-center rounded-full text-surface-600 hover:bg-surface-100 disabled:opacity-50 dark:text-surface-300 dark:hover:bg-surface-800"
					aria-label="Back 5 seconds"
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M3 12a9 9 0 1 0 9-9 9.7 9.7 0 0 0-6.7 2.8L3 8" />
						<path d="M3 3v5h5" />
					</svg>
				</button>
			{/if}
			{#if transport}
				<button
					type="button"
					onclick={() => playPause()}
					disabled={!ready}
					class="focus-live flex h-11 w-11 items-center justify-center rounded-full bg-accent-500 text-white shadow-sm hover:bg-accent-600 disabled:opacity-50"
					aria-label={playing ? 'Pause' : 'Play'}
				>
					{#if playing}
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
							<rect x="6" y="4" width="4" height="16" rx="1" />
							<rect x="14" y="4" width="4" height="16" rx="1" />
						</svg>
					{:else}
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
							<path
								d="M8 5.14v13.72a1 1 0 001.5.86l11-6.86a1 1 0 000-1.72l-11-6.86a1 1 0 00-1.5.86z"
							/>
						</svg>
					{/if}
				</button>
			{/if}
			{#if practice && transport}
				<button
					type="button"
					onclick={() => seekTo(Math.min(totalDuration, currentTime + 5))}
					disabled={!ready}
					class="focus-live flex h-11 w-11 items-center justify-center rounded-full text-surface-600 hover:bg-surface-100 disabled:opacity-50 dark:text-surface-300 dark:hover:bg-surface-800"
					aria-label="Forward 5 seconds"
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M21 12a9 9 0 1 1-9-9 9.7 9.7 0 0 1 6.7 2.8L21 8" />
						<path d="M21 3v5h-5" />
					</svg>
				</button>
			{/if}
			{#if readout}
				<span class="text-sm text-surface-600 dark:text-surface-300">
					<Digits value={formatDuration(Math.round(currentTime))} />
					<span class="text-surface-400 dark:text-surface-300">/</span>
					<Digits value={formatDuration(Math.round(totalDuration))} />
				</span>
			{/if}
			{#if controls}
				<div class="ml-auto flex items-center gap-3">
					{@render controls()}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* Clips the zoomed lane sideways only: the time bubble over a dragged edge
	   still shows above it */
	.lane-clip {
		overflow-x: clip;
	}
	/* Region resize handles ship with inline rgba(0,0,0,.5) borders — invisible
	   on navy. The shadow root is open, so ::part can restyle them (inline
	   styles need !important). Armed loop lights the handles chartreuse. */
	:global(.waveform-region-host > div::part(region-handle)) {
		border-color: color-mix(in srgb, var(--color-surface-400) 80%, transparent) !important;
	}
	:global(.waveform-region-host.loop-active > div::part(region-handle)) {
		border-color: var(--color-neon-400) !important;
	}
</style>
