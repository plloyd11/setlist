<script lang="ts">
	import { onMount } from 'svelte';
	import { irGain, irShares, rig } from '#lib/utils/rig.svelte.js';
	import { formatDb } from '#lib/utils/rigFormat.js';
	import {
		blendedCab,
		cabResponse,
		filterResponse,
		type CabResponse
	} from '#lib/utils/rigResponse.js';
	import { getRigFileBytes } from '#lib/utils/rigStore.js';
	import { fabLabel } from './fab.js';
	import RigBandPanel from './RigBandPanel.svelte';
	import RigToggle from './RigToggle.svelte';
	import RigTunerCard from './RigTunerCard.svelte';
	import {
		BAND_DB,
		bandActive,
		bandDb,
		bandFilter,
		bandHz,
		bandReadout,
		BANDS,
		bandsFor,
		isCut,
		resetBand,
		setBandDb,
		setCutHz,
		type ScopeBand
	} from './scopeBands.js';
	import { ScopePlot } from './scopePlot.js';
	import ScopeSound from './ScopeSound.svelte';

	/**
	 * The rig's display: the cab's response, the EQ drawn over it and the sound itself
	 * behind, with every band a dot that can be dragged. The picture is the control. The
	 * curves come from the same filters the chain runs (rigResponse.ts).
	 */

	const VIEW_KEY = 'practice:rig:scope:v1';
	const LINES = [1, 10, 100, 1000, 10_000]
		.flatMap((decade) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => n * decade))
		.filter((hz) => hz >= 20 && hz <= 20_000);
	const NAMED: [number, string][] = [
		[20, '20'],
		[50, '50'],
		[100, '100'],
		[200, '200'],
		[500, '500'],
		[1000, '1k'],
		[2000, '2k'],
		[5000, '5k'],
		[10_000, '10k'],
		[20_000, '20k']
	];

	/** How it's being looked at, remembered in this browser */
	let view = $state({ wide: true, analyzer: true, guitar: true });

	onMount(() => {
		rig.scopes += 1;
		try {
			const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}');
			view = {
				wide: saved?.wide !== false,
				analyzer: saved?.analyzer !== false,
				guitar: saved?.guitar !== false
			};
		} catch {
			// Corrupt or blocked storage: everything on
		}
		return () => {
			rig.scopes -= 1;
		};
	});

	function toggleView(key: keyof typeof view) {
		view[key] = !view[key];
		try {
			localStorage.setItem(VIEW_KEY, JSON.stringify(view));
		} catch {
			// Blocked storage: it holds for this visit
		}
	}

	let width = $state(0);
	let height = $state(0);
	/** On a phone there's no room for the words: the switches still name the lines */
	let roomy = $derived(width > 480);
	let plot = $derived(new ScopePlot(width, height, view.wide));

	let nam = $derived(rig.settings.mode === 'nam');
	let bands = $derived(bandsFor(nam));
	let showGuitar = $derived(view.guitar && nam);

	let picked = $state<ScopeBand | null>(null);
	let selected = $derived(picked && bands.includes(picked) ? picked : null);
	let hovered = $state<ScopeBand | null>(null);
	let dragging = $state<ScopeBand | null>(null);
	let tagged = $derived(dragging ?? (hovered !== selected ? hovered : null));

	/** What each IR does, worked out once a file and kept: the mix only adds two of them */
	let cabs = $state.raw<Record<string, CabResponse>>({});
	const asked = new Set<string>();
	$effect(() => {
		for (const id of [rig.setup.irId, rig.setup.irId2]) if (id) void readCab(id);
	});

	async function readCab(id: string) {
		if (asked.has(id)) return;
		asked.add(id);
		try {
			const bytes = await getRigFileBytes('irs', id);
			if (!bytes) throw new Error('IR missing from storage');
			// A cab's shape hardly changes with the interface's rate: 48 kHz does for the picture
			const audio = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes);
			const channels = Array.from({ length: audio.numberOfChannels }, (_, i) =>
				audio.getChannelData(i)
			);
			const scale = irGain(channels, audio.sampleRate) / channels.length;
			const taps = new Float32Array(audio.length);
			for (const channel of channels) channel.forEach((sample, i) => (taps[i] += sample * scale));
			cabs = { ...cabs, [id]: cabResponse(taps, audio.sampleRate) };
		} catch {
			// The rig says so itself if an IR won't load. Asked for again if it's picked again.
			asked.delete(id);
		}
	}

	let rate = $derived(rig.sampleRate ?? 48_000);
	let shapes = $derived(
		bands.filter(bandActive).map((band) => ({ band, db: filterResponse([bandFilter(band)], rate) }))
	);
	let sum = $derived(filterResponse(bands.filter(bandActive).map(bandFilter), rate));
	let cab = $derived.by(() => {
		const { irId, irId2, irBlend } = rig.setup;
		const first = irId ? cabs[irId] : undefined;
		const second = irId2 ? cabs[irId2] : undefined;
		return blendedCab([first, second], irShares(irBlend, !!first, !!second));
	});
	let heard = $derived(cab?.map((db, i) => db + sum[i]) ?? null);
	let noCab = $derived(rig.ready && !rig.setup.irId && !rig.setup.irId2);

	let rows = $derived.by(() => {
		const step = view.wide ? 6 : 3;
		const levels: number[] = [];
		for (let db = plot.top - step; db > plot.bottom; db -= step) levels.push(db);
		return levels;
	});

	const place = (band: ScopeBand) => ({
		x: plot.x(bandHz(band)),
		y: plot.y(isCut(band) ? 0 : bandDb(band))
	});

	let start = { x: 0, y: 0, value: 0 };

	function pointerdown(e: PointerEvent & { currentTarget: HTMLElement }, band: ScopeBand) {
		if (e.button !== 0) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		start = { x: e.clientX, y: e.clientY, value: isCut(band) ? bandHz(band) : bandDb(band) };
		dragging = band;
		picked = band;
	}

	function pointermove(e: PointerEvent, band: ScopeBand) {
		if (dragging !== band) return;
		const dx = e.clientX - start.x;
		const dy = e.clientY - start.y;
		// A press that hardly moves is a click, not a nudge
		if (Math.abs(dx) + Math.abs(dy) < 2) return;
		const fine = e.shiftKey ? 0.2 : 1;
		if (isCut(band)) setCutHz(band, plot.hz(plot.x(start.value) + dx * fine));
		else setBandDb(band, clampDb(start.value - (dy * fine) / plot.pixelsPerDb));
	}

	const clampDb = (db: number) => Math.min(BAND_DB, Math.max(-BAND_DB, db));

	function keydown(e: KeyboardEvent, band: ScopeBand) {
		const steps: Record<string, number> = {
			ArrowUp: 1,
			ArrowRight: 1,
			ArrowDown: -1,
			ArrowLeft: -1,
			PageUp: 5,
			PageDown: -5
		};
		if (e.key in steps) {
			const by = steps[e.key];
			if (isCut(band)) setCutHz(band, bandHz(band) * Math.pow(1.06, by));
			else setBandDb(band, clampDb(bandDb(band) + by * 0.5));
		} else if (e.key === 'Enter' || e.key === ' ') picked = selected === band ? null : band;
		else if (e.key === 'Backspace' || e.key === 'Delete') resetBand(band);
		else if (e.key === 'Escape' && selected) picked = null;
		else return;
		e.preventDefault();
	}
</script>

{#snippet key(text: string, color: string)}
	<span class="flex items-center gap-1.5">
		<span class="h-0.5 w-3 rounded-full" style:background-color={color}></span>
		<span class="{fabLabel} text-fab-soft">{text}</span>
	</span>
{/snippet}

<div
	bind:clientWidth={width}
	bind:clientHeight={height}
	role="group"
	aria-label="Display"
	class="relative h-full min-h-0 w-full overflow-hidden rounded-lg bg-linear-to-b from-fab-display to-fab-void ring-1 ring-black/70 ring-inset"
>
	{#if width > 0}
		<!-- A press on the display itself lets go of the picked band. Escape on its dot does too. -->
		<svg
			{width}
			{height}
			class="absolute inset-0"
			aria-hidden="true"
			onpointerdown={() => (picked = null)}
		>
			{#each LINES as hz (hz)}
				<line
					x1={plot.x(hz)}
					x2={plot.x(hz)}
					y2={height}
					stroke="#fff"
					stroke-opacity={hz === 100 || hz === 1000 || hz === 10_000 ? 0.09 : 0.04}
				/>
			{/each}
			{#each rows as db (db)}
				<line
					x2={width}
					y1={plot.y(db)}
					y2={plot.y(db)}
					stroke="#fff"
					stroke-opacity={db === 0 ? 0.28 : 0.05}
				/>
			{/each}
		</svg>

		<ScopeSound {plot} analyzer={view.analyzer} guitar={showGuitar} />

		<svg {width} {height} class="pointer-events-none absolute inset-0" aria-hidden="true">
			<defs>
				<linearGradient id="rig-cab-fill" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="var(--color-fab-teal)" stop-opacity="0.12" />
					<stop offset="1" stop-color="var(--color-fab-teal)" stop-opacity="0" />
				</linearGradient>
			</defs>
			<!-- Each band's own shape, filled from the zero line in its colour -->
			{#each shapes as { band, db } (band)}
				{@const lit = band === selected || band === hovered || band === dragging}
				<g style:color={BANDS[band].color}>
					<path d={plot.area(db, plot.y(0))} fill="currentColor" fill-opacity={lit ? 0.3 : 0.17} />
					<path
						d={plot.line(db)}
						fill="none"
						stroke="currentColor"
						stroke-opacity={lit ? 0.95 : 0.6}
					/>
				</g>
			{/each}
			<!-- The cab: as it is, faintly, once the EQ has changed it; then what's heard -->
			{#if cab && heard}
				{#if shapes.length > 0}
					<path
						d={plot.line(cab)}
						fill="none"
						stroke="var(--color-fab-teal)"
						stroke-opacity="0.4"
						stroke-dasharray="3 3"
					/>
				{/if}
				<path d={plot.area(heard, height)} fill="url(#rig-cab-fill)" />
				<path
					data-testid="rig-cab-curve"
					d={plot.line(heard)}
					fill="none"
					stroke="var(--color-fab-teal)"
					stroke-width="1.4"
					stroke-linejoin="round"
				/>
			{/if}
			<!-- Everything the EQ does, in one line -->
			<g fill="none" stroke="var(--color-fab-yellow)" stroke-linejoin="round">
				<path d={plot.line(sum)} stroke-width="6" stroke-opacity="0.16" />
				<path data-testid="rig-eq-curve" d={plot.line(sum)} stroke-width="2" />
			</g>
			<g font-size="11" font-weight="500">
				{#each rows as db (db)}
					<text
						x={width - 8}
						y={plot.y(db) + 4}
						text-anchor="end"
						fill="var(--color-fab-yellow)"
						fill-opacity={db === 0 ? 0.95 : 0.7}>{db > 0 ? `+${db}` : db}</text
					>
				{/each}
				{#each NAMED as [hz, text] (hz)}
					<!-- On a phone there's no room for them all -->
					{#if roomy || [50, 200, 1000, 5000].includes(hz)}
						<!-- The last one sits left of its line, where there's room for it -->
						<text
							x={plot.x(hz) + (hz === 20_000 ? -4 : 4)}
							y={height - 7}
							text-anchor={hz === 20_000 ? 'end' : 'start'}
							fill="var(--color-fab-muted)">{text}</text
						>
					{/if}
				{/each}
			</g>
		</svg>

		{#if noCab}
			<p
				class="pointer-events-none absolute inset-x-6 text-center text-xs text-fab-soft"
				style:top="{plot.y(view.wide ? -22 : -8)}px"
			>
				{nam
					? 'No cab IR. Pick one, unless the amp model has the cab in it.'
					: "No cab IR. A load box's line out sounds harsh without one, so pick one."}
			</p>
		{/if}

		{#each bands as band (band)}
			{@const at = place(band)}
			{@const color = BANDS[band].color}
			<!-- A tone band with the EQ switched off is there but isn't heard -->
			{@const asleep = !isCut(band) && !rig.setup.toneOn}
			<div
				role="slider"
				tabindex="0"
				aria-label="{BANDS[band].title} band"
				aria-valuemin={isCut(band) ? 20 : -BAND_DB}
				aria-valuemax={isCut(band) ? 20_000 : BAND_DB}
				aria-valuenow={isCut(band) ? Math.round(bandHz(band)) : bandDb(band)}
				aria-valuetext={bandReadout(band)}
				title="{BANDS[band].title}. Drag to shape it, Shift for fine, double-click to reset."
				onpointerdown={(e) => pointerdown(e, band)}
				onpointermove={(e) => pointermove(e, band)}
				onpointerup={() => (dragging = null)}
				onpointercancel={() => (dragging = null)}
				onpointerenter={() => (hovered = band)}
				onpointerleave={() => (hovered = null)}
				ondblclick={() => resetBand(band)}
				onkeydown={(e) => keydown(e, band)}
				class="focus-live group absolute -mt-4 -ml-4 flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-full select-none active:cursor-grabbing pointer-coarse:-mt-5.5 pointer-coarse:-ml-5.5 pointer-coarse:h-11 pointer-coarse:w-11"
				style:left="{at.x}px"
				style:top="{at.y}px"
			>
				<span
					class="absolute h-5 w-5 rounded-full border-2 border-white transition-opacity duration-100 {band ===
					selected
						? ''
						: 'opacity-0 group-hover:opacity-55'}"
				></span>
				<span
					class="h-3 w-3 rounded-full"
					style:background-color={asleep ? 'transparent' : color}
					style:box-shadow={asleep ? `inset 0 0 0 1.5px ${color}` : `0 0 8px ${color}`}
				></span>
			</div>
		{/each}

		{#if tagged}
			{@const at = place(tagged)}
			<!-- The small label that follows a dot while it's under the pointer -->
			<p
				aria-hidden="true"
				class="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border border-white/10 bg-fab-high px-2 py-1 whitespace-nowrap"
				style:left="{Math.min(Math.max(at.x, 70), width - 110)}px"
				style:top="{at.y + (at.y > 44 ? -28 : 28)}px"
			>
				<span class={fabLabel} style:color={BANDS[tagged].color}>{BANDS[tagged].title}</span>
				<span class="text-xs font-medium">
					{isCut(tagged) ? bandReadout(tagged) : formatDb(bandDb(tagged))}
				</span>
			</p>
		{/if}
	{/if}

	<!-- Over the picture: what each line is, and what's drawn. Presses fall through between. -->
	<div class="pointer-events-none absolute inset-x-0 top-0 pt-2.5 pr-11 pl-3">
		<div class="flex flex-wrap-reverse items-center justify-between gap-x-5 gap-y-2">
			<div class="flex items-center gap-x-3.5 {roomy ? '' : 'hidden'}" aria-hidden="true">
				{@render key('EQ', 'var(--color-fab-yellow)')}
				{@render key('Cab', 'var(--color-fab-teal)')}
				{#if showGuitar}{@render key('Guitar', 'var(--color-fab-pink)')}{/if}
				{#if view.analyzer}{@render key('Output', 'rgba(255, 255, 255, 0.5)')}{/if}
			</div>
			<div class="pointer-events-auto ml-auto flex items-center gap-3.5">
				{#if nam}
					<RigToggle
						label="EQ"
						name="EQ on the display"
						on={rig.setup.toneOn}
						tint="var(--color-fab-yellow)"
						title="The amp's tone stack. Off, the five bands are left out and only the two filters act."
						ontoggle={() => rig.setToneOn(!rig.setup.toneOn)}
					/>
					<RigToggle
						label="Guitar"
						on={view.guitar}
						tint="var(--color-fab-pink)"
						title="Draws your guitar's own tone before the amp, averaged over the last several seconds."
						ontoggle={() => toggleView('guitar')}
					/>
				{/if}
				<RigToggle
					label="Analyzer"
					on={view.analyzer}
					tint="var(--color-fab-text)"
					title="Draws the sound going to your headphones behind the curves."
					ontoggle={() => toggleView('analyzer')}
				/>
				<button
					type="button"
					aria-label="Range: {view.wide ? 48 : 24} dB"
					title="The display's range: wide to see the whole cab, close to see the EQ."
					onclick={() => toggleView('wide')}
					class="focus-live rounded-md border border-fab-yellow/35 bg-fab-yellow/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-fab-yellow"
				>
					{view.wide ? 48 : 24} dB
				</button>
			</div>
		</div>
		{#if roomy && showGuitar && !rig.guitarCurve && !rig.tunerOn}
			<p class="mt-1.5 text-xs text-fab-soft" data-testid="rig-guitar-hint">
				{rig.monitoring
					? "Play for a few seconds to see your guitar's curve."
					: "Turn the rig on and play to see your guitar's curve."}
			</p>
		{/if}
	</div>

	{#if rig.tunerOn}
		<RigTunerCard />
	{/if}

	{#if selected}
		<RigBandPanel band={selected} {bands} onselect={(band) => (picked = band)} />
	{/if}
</div>
