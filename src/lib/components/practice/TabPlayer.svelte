<script lang="ts">
	import { onMount } from 'svelte';
	import type { AlphaTabApi, model } from '@coderline/alphatab';
	import type { TabSyncPoint } from '#lib/types/database.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { practiceShortcut } from '#lib/utils/practiceKeys.js';
	import {
		START_POINT,
		TabFollower,
		barPasses,
		nearestPass,
		nudgePoints,
		pinPass,
		type TabFollowSource
	} from '#lib/utils/tabFollow.js';
	import { alignVisualsWithSound } from '#lib/utils/tabSoundSync.js';

	let {
		url,
		tuxGuitar = false,
		downloadHref,
		keyboard = false,
		follow = null
	}: {
		url: string;
		/** A .tg file, which alphaTab can't read: it gets converted here first */
		tuxGuitar?: boolean;
		downloadHref: string | null;
		/** Answer to Space and L: for when no audio mix on the page is using them */
		keyboard?: boolean;
		/** The song's recording, for the tab to follow instead of playing itself */
		follow?: TabFollowSource | null;
	} = $props();

	/** One nudge of the whole map: about where a listener starts to notice */
	const NUDGE_MS = 10;
	const SAVE_AFTER_MS = 600;

	const SPEEDS = [0.25, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1];

	let sheet = $state<HTMLDivElement>();
	let viewport = $state<HTMLDivElement>();
	let api: AlphaTabApi | null = null;
	let score: model.Score | null = null;
	let lib: typeof import('@coderline/alphatab') | null = null;
	let follower: TabFollower | null = null;

	// Following the recording: the waveform is the transport, and the map says where
	// each bar lands in the mix that's on. Edits are kept here by mix until they're saved.
	let following = $state(false);
	let lining = $state(false);
	let variantId = $state<string | null>(null);
	let points = $state<TabSyncPoint[] | null>(null);
	let history = $state<TabSyncPoint[][]>([]);
	let saveState = $state<'idle' | 'saving' | 'saved' | 'failed'>('idle');
	const edited = new Map<string, TabSyncPoint[] | null>();
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** The edit waiting out the debounce, and which mix it's for */
	let pendingSave: { id: string; send: () => void } | null = null;
	/** Saves go one after another, so a slow one can't land after a newer one */
	let saving: Promise<unknown> = Promise.resolve();
	let saveSeq = 0;

	let status = $state<'loading' | 'ready' | 'failed'>('loading');
	let playerReady = $state(false);
	let playing = $state(false);
	let currentMs = $state(0);
	let endMs = $state(0);
	let trackNames = $state<string[]>([]);
	let activeTrack = $state(0);
	let muted = $state<number[]>([]);
	let soloed = $state<number[]>([]);
	let speed = $state(1);
	let looping = $state(false);
	let countIn = $state(false);
	let clickOn = $state(false);
	let showNotation = $state(false);
	let moreOpen = $state(false);

	// Tokens, so the tab reads as part of the screen in either theme
	function themeColors() {
		const style = getComputedStyle(document.documentElement);
		const token = (name: string, fallback: string) =>
			style.getPropertyValue(name).trim() || fallback;
		const dark = document.documentElement.classList.contains('dark');
		const ink = dark
			? token('--color-surface-100', '#e8eff5')
			: token('--color-surface-900', '#131b28');
		const line = token('--color-surface-400', '#5a7190');
		return {
			mainGlyphColor: ink,
			secondaryGlyphColor: line,
			scoreInfoColor: ink,
			staffLineColor: line,
			barSeparatorColor: line,
			barNumberColor: line
		};
	}

	/** Tab alone by default, as you'd read it to learn a part. Only stringed parts have tab. */
	function applyStaffVisibility() {
		for (const track of score?.tracks ?? []) {
			for (const staff of track.staves) {
				// Drum tracks can carry a tuning too, which means nothing for them
				if (staff.tuning.length > 0 && !staff.isPercussion) {
					staff.showTablature = true;
					staff.showStandardNotation = showNotation;
				}
			}
		}
	}

	onMount(() => {
		let cancelled = false;
		let stopAligning: (() => void) | undefined;

		(async () => {
			try {
				// Loaded here so nobody pays for the library until they open a tab
				const alphaTab = await import('@coderline/alphatab');
				lib = alphaTab;
				const response = await fetch(url);
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const data = await response.arrayBuffer();
				// Only for this format, so a Guitar Pro file never loads the converter
				const tg = tuxGuitar ? await import('#lib/utils/tuxguitar/load.js') : null;
				const tgSong = tg ? await tg.readTuxGuitar(data) : null;
				if (cancelled || !sheet) return;

				api = new alphaTab.AlphaTabApi(sheet, {
					core: { fontDirectory: '/font/', engine: 'svg' },
					display: { resources: themeColors() },
					// The page already says what this is, and a phone needs the height
					notation: {
						elements: new Map(
							[
								alphaTab.NotationElement.ScoreTitle,
								alphaTab.NotationElement.ScoreSubTitle,
								alphaTab.NotationElement.ScoreArtist,
								alphaTab.NotationElement.ScoreAlbum,
								alphaTab.NotationElement.ScoreWords,
								alphaTab.NotationElement.ScoreMusic,
								alphaTab.NotationElement.ScoreWordsAndMusic,
								alphaTab.NotationElement.ScoreCopyright
							].map((element) => [element, false])
						)
					},
					player: {
						playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
						soundFont: '/soundfont/sonivox.sf2',
						scrollElement: viewport,
						enableCursor: true,
						enableUserInteraction: true
					}
				});
				stopAligning = alignVisualsWithSound(api, alphaTab);
				api.metronomeVolume = 0;
				api.countInVolume = 0;

				api.scoreLoaded.on((loaded) => {
					score = loaded;
					trackNames = loaded.tracks.map((t, i) => t.name || `Track ${i + 1}`);
					applyStaffVisibility();
				});
				api.renderFinished.on(() => (status = 'ready'));
				api.playerReady.on(() => {
					playerReady = true;
					// The points go to the player that's just loaded the song
					if (following) applyPoints();
				});
				api.playerStateChanged.on((e) => {
					playing = e.state === alphaTab.synth.PlayerState.Playing;
				});
				api.playerPositionChanged.on((e) => {
					currentMs = e.currentTime;
					endMs = e.endTime;
				});
				api.error.on(() => (status = 'failed'));

				if (tg && tgSong) {
					api.renderScore(tg.tgToScore(tgSong, alphaTab.model, api.settings), [0]);
				} else {
					api.load(data);
				}
			} catch {
				if (!cancelled) status = 'failed';
			}
		})();

		// A tab lined up with this mix follows it from the start. The player loads after
		// the tab does, so look until it's there, for a minute at most.
		const watchUntil = Date.now() + 60_000;
		const watch = follow
			? setInterval(() => {
					if (status === 'failed' || Date.now() > watchUntil) return clearInterval(watch);
					const clock = follow?.clock();
					if (!clock || !api || !score) return;
					clearInterval(watch);
					if (mapFor(clock.variantId)) setFollowing(true);
				}, 250)
			: undefined;

		return () => {
			cancelled = true;
			clearInterval(watch);
			// An edit still waiting to save goes now, rather than not at all
			flushSave();
			follower?.stop();
			follower = null;
			stopAligning?.();
			api?.destroy();
			api = null;
		};
	});

	function mapFor(id: string): TabSyncPoint[] | null {
		return edited.has(id) ? (edited.get(id) ?? null) : (follow?.mapFor(id) ?? null);
	}

	/** Put the map into the score; a mix with none starts bar 1 at the top */
	function applyPoints() {
		if (!api || !score) return;
		try {
			score.applyFlatSyncPoints(points && points.length > 0 ? points : [START_POINT]);
			if (api.isReadyForPlayback) api.updateSyncPoints();
		} catch {
			// The map is from another version of the file: the tab plays as written
		}
		follower?.resync();
	}

	function setFollowing(on: boolean) {
		if (!api || !lib || !follow || on === following) return;
		following = on;
		if (on) {
			api.stop();
			// The synth's own extras would play over nothing, and a count-in would start on
			// every play and throw the cursor back to the top
			api.countInVolume = 0;
			api.metronomeVolume = 0;
			api.settings.player.playerMode = lib.PlayerMode.EnabledExternalMedia;
			api.updateSettings();
			follower = new TabFollower(api, lib, follow);
			follower.onvariant = (id) => {
				// An edit for the mix being left still gets saved, to that mix
				flushSave();
				variantId = id;
				points = mapFor(id);
				history = [];
				applyPoints();
			};
			variantId = follower.variantId;
			points = variantId ? mapFor(variantId) : null;
			applyPoints();
			follower.start();
			lining = !points;
		} else {
			follower?.stop();
			follower = null;
			lining = false;
			flushSave();
			// The recording's map would skew the synth's own timing
			try {
				score?.applyFlatSyncPoints([]);
			} catch {
				// Nothing to clear
			}
			api.settings.player.playerMode = lib.PlayerMode.EnabledSynthesizer;
			api.updateSettings();
			api.playbackSpeed = speed;
			api.isLooping = looping;
			api.countInVolume = countIn ? 1 : 0;
			api.metronomeVolume = clickOn ? 1 : 0;
		}
	}

	function edit(next: TabSyncPoint[] | null) {
		history = [...history, points ?? []].slice(-50);
		setPoints(next);
	}

	function setPoints(next: TabSyncPoint[] | null) {
		points = next && next.length > 0 ? next : null;
		if (variantId) edited.set(variantId, points);
		applyPoints();
		scheduleSave();
	}

	function scheduleSave() {
		const id = variantId;
		const source = follow;
		if (!id || !source) return;
		const snapshot = points ?? [];
		// Another mix's edit is still waiting: it goes now, not lost under this one
		if (pendingSave && pendingSave.id !== id) flushSave();
		clearTimeout(saveTimer);
		saveState = 'saving';
		pendingSave = {
			id,
			send: () => {
				const seq = ++saveSeq;
				saving = saving
					.then(() => source.save(id, snapshot).catch(() => false))
					.then((ok) => {
						// Only the newest save gets to say how it went
						if (seq === saveSeq) saveState = ok ? 'saved' : 'failed';
					});
			}
		};
		saveTimer = setTimeout(flushSave, SAVE_AFTER_MS);
	}

	function flushSave() {
		clearTimeout(saveTimer);
		const pending = pendingSave;
		pendingSave = null;
		pending?.send();
	}

	const passes = () => barPasses(api?.tickCache?.masterBars ?? []);

	/** Bar 1 starts where the recording is now */
	function barOneHere() {
		const clock = follow?.clock();
		if (!clock) return;
		edit(pinPass(points ?? [], passes(), 0, clock.getTime() * 1000));
	}

	/** The downbeat nearest the cursor is now */
	function tapDownbeat() {
		const clock = follow?.clock();
		if (!clock || !api || !points) return;
		const all = passes();
		edit(pinPass(points, all, nearestPass(all, api.tickPosition), clock.getTime() * 1000));
	}

	function nudge(deltaMs: number) {
		if (points) edit(nudgePoints(points, deltaMs));
	}

	function undo() {
		const previous = history.at(-1);
		if (previous === undefined) return;
		history = history.slice(0, -1);
		setPoints(previous);
	}

	function togglePlay() {
		api?.playPause();
	}

	function selectTrack(e: Event) {
		activeTrack = Number((e.currentTarget as HTMLSelectElement).value);
		const track = score?.tracks[activeTrack];
		if (track) api?.renderTracks([track]);
	}

	function toggleIn(list: number[], index: number): number[] {
		return list.includes(index) ? list.filter((i) => i !== index) : [...list, index];
	}

	function toggleMute() {
		const track = score?.tracks[activeTrack];
		if (!track) return;
		muted = toggleIn(muted, activeTrack);
		api?.changeTrackMute([track], muted.includes(activeTrack));
	}

	function toggleSolo() {
		const track = score?.tracks[activeTrack];
		if (!track) return;
		soloed = toggleIn(soloed, activeTrack);
		api?.changeTrackSolo([track], soloed.includes(activeTrack));
	}

	function setSpeed(e: Event) {
		speed = Number((e.currentTarget as HTMLSelectElement).value);
		if (api) api.playbackSpeed = speed;
	}

	function toggleLoop() {
		looping = !looping;
		if (api) api.isLooping = looping;
	}

	function toggleCountIn() {
		countIn = !countIn;
		if (api) api.countInVolume = countIn ? 1 : 0;
	}

	function toggleClick() {
		clickOn = !clickOn;
		if (api) api.metronomeVolume = clickOn ? 1 : 0;
	}

	function toggleNotation() {
		showNotation = !showNotation;
		applyStaffVisibility();
		api?.render();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!keyboard || following || status !== 'ready') return;
		const action = practiceShortcut(e);
		if (action === 'playPause' && playerReady) {
			e.preventDefault();
			if (!e.repeat) togglePlay();
		} else if (action === 'toggleLoop') {
			e.preventDefault();
			toggleLoop();
		}
	}

	const toggleClass = (on: boolean) =>
		`focus-live min-h-11 rounded-lg border px-3 text-sm font-medium ${
			on
				? 'border-accent-500 bg-accent-500 text-white'
				: 'border-surface-300 text-surface-700 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-800'
		}`;
	const selectClass =
		'focus-live min-h-11 max-w-44 rounded-lg border border-surface-300 bg-surface-50 px-2 text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100';
</script>

<svelte:window onkeydown={handleKeydown} />

<section aria-label="Tab player" class="tab-player">
	{#if status === 'failed'}
		<div
			role="alert"
			class="rounded-xl border border-surface-200 bg-surface-50 p-6 text-center dark:border-surface-700 dark:bg-surface-900"
		>
			<p class="text-sm text-surface-700 dark:text-surface-300">
				Couldn't open this file. It may be damaged, or saved in a format the player doesn't read.
			</p>
			{#if downloadHref}
				<a
					href={downloadHref}
					class="focus-live mt-4 inline-block rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
				>
					Download it instead
				</a>
			{/if}
		</div>
	{:else}
		<div class="flex flex-wrap items-center gap-2">
			{#if follow}
				<!-- The recording as the tab's clock: the waveform's transport, speed and loop -->
				<button
					type="button"
					onclick={() => setFollowing(!following)}
					aria-pressed={following}
					disabled={status !== 'ready'}
					class="{toggleClass(following)} disabled:opacity-50"
				>
					Follow the recording
				</button>
			{/if}
			{#if !following}
				<button
					type="button"
					onclick={togglePlay}
					disabled={!playerReady}
					aria-label={playing ? 'Pause tab' : 'Play tab'}
					class="focus-live flex h-11 w-11 items-center justify-center rounded-full bg-accent-500 text-white shadow-sm hover:bg-accent-600 disabled:opacity-50"
				>
					{#if playing}
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<rect x="6" y="4" width="4" height="16" rx="1" />
							<rect x="14" y="4" width="4" height="16" rx="1" />
						</svg>
					{:else}
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path
								d="M8 5.14v13.72a1 1 0 001.5.86l11-6.86a1 1 0 000-1.72l-11-6.86a1 1 0 00-1.5.86z"
							/>
						</svg>
					{/if}
				</button>
			{/if}
			<span data-testid="tab-time" class="text-sm text-surface-600 dark:text-surface-300">
				{formatDuration(Math.floor(currentMs / 1000))} / {formatDuration(Math.floor(endMs / 1000))}
			</span>

			{#if following}
				<button
					type="button"
					onclick={() => (lining = !lining)}
					aria-expanded={lining}
					class={toggleClass(lining)}
				>
					Line up
				</button>
			{:else}
				<label class="sr-only" for="tab-speed">Tab speed</label>
				<select id="tab-speed" value={speed} onchange={setSpeed} class={selectClass}>
					{#each SPEEDS as option (option)}
						<option value={option}>{Math.round(option * 100)}%</option>
					{/each}
				</select>
				<button
					type="button"
					onclick={toggleLoop}
					aria-pressed={looping}
					class={toggleClass(looping)}
				>
					Loop
				</button>
			{/if}
			<button
				type="button"
				onclick={() => (moreOpen = !moreOpen)}
				aria-expanded={moreOpen}
				class="{toggleClass(moreOpen)} md:hidden"
			>
				More
			</button>
			<div
				class="{moreOpen ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 md:flex md:w-auto"
			>
				{#if trackNames.length > 1}
					<label class="sr-only" for="tab-track">Track</label>
					<select id="tab-track" value={activeTrack} onchange={selectTrack} class={selectClass}>
						{#each trackNames as name, i (i)}
							<option value={i}>{name}</option>
						{/each}
					</select>
					{#if !following}
						<button
							type="button"
							onclick={toggleSolo}
							aria-pressed={soloed.includes(activeTrack)}
							class={toggleClass(soloed.includes(activeTrack))}
						>
							Solo
						</button>
						<button
							type="button"
							onclick={toggleMute}
							aria-pressed={muted.includes(activeTrack)}
							class={toggleClass(muted.includes(activeTrack))}
						>
							Mute
						</button>
					{/if}
				{/if}

				{#if !following}
					<button
						type="button"
						onclick={toggleCountIn}
						aria-pressed={countIn}
						class={toggleClass(countIn)}
					>
						Count-in
					</button>
					<button
						type="button"
						onclick={toggleClick}
						aria-pressed={clickOn}
						class={toggleClass(clickOn)}
					>
						Click
					</button>
				{/if}
				<button
					type="button"
					onclick={toggleNotation}
					aria-pressed={showNotation}
					class={toggleClass(showNotation)}
				>
					Notation
				</button>
			</div>
		</div>
		{#if following && lining}
			{@render lineUp()}
		{/if}
		<p class="mt-1 hidden text-xs text-surface-500 md:block dark:text-surface-300">
			{#if following}
				The tab follows the recording, at its speed and through its loop. Click a note to move the
				recording there.
			{:else}
				Drag across the tab to choose a section, then Loop to repeat it.
			{/if}
		</p>

		<!-- isolate: alphaTab puts its cursors at z-index 1000, which would otherwise
		     draw them over the side nav when it opens across the page -->
		<div
			bind:this={viewport}
			class="tab-viewport relative isolate mt-2 h-[58dvh] overflow-auto rounded-xl border border-surface-200 bg-surface-50 dark:border-surface-700 dark:bg-surface-900"
		>
			{#if status === 'loading'}
				<div
					class="absolute inset-3 animate-pulse rounded bg-surface-100 motion-reduce:animate-none dark:bg-surface-800"
					aria-hidden="true"
				></div>
			{/if}
			<div bind:this={sheet}></div>
		</div>
	{/if}
</section>

{#snippet lineUp()}
	<div
		role="group"
		aria-label="Line up"
		class="mt-2 rounded-lg border border-surface-200 bg-surface-50 p-3 text-sm text-surface-700 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-300"
	>
		<ol class="space-y-2">
			<li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
				<span class="min-w-0 flex-1 basis-56">
					<span class="font-medium text-surface-900 dark:text-surface-100">1.</span>
					Put the recording on the first beat of bar 1, then:
				</span>
				<button type="button" onclick={barOneHere} class={toggleClass(false)}>
					Bar 1 is here
				</button>
			</li>
			<li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
				<span class="min-w-0 flex-1 basis-56">
					<span class="font-medium text-surface-900 dark:text-surface-100">2.</span>
					Where the cursor drifts, tap on a downbeat as it goes by. A few at section starts is plenty.
				</span>
				<button
					type="button"
					onclick={tapDownbeat}
					disabled={!points}
					class="{toggleClass(false)} disabled:opacity-50"
				>
					Tap downbeat
				</button>
			</li>
		</ol>
		<div
			class="mt-3 flex flex-wrap items-center gap-2 border-t border-surface-200 pt-3 dark:border-surface-700"
		>
			<button
				type="button"
				aria-label="Earlier by {NUDGE_MS} ms"
				onclick={() => nudge(-NUDGE_MS)}
				disabled={!points}
				class="{toggleClass(false)} disabled:opacity-50"
			>
				&minus;{NUDGE_MS} ms
			</button>
			<button
				type="button"
				aria-label="Later by {NUDGE_MS} ms"
				onclick={() => nudge(NUDGE_MS)}
				disabled={!points}
				class="{toggleClass(false)} disabled:opacity-50"
			>
				+{NUDGE_MS} ms
			</button>
			<button
				type="button"
				onclick={undo}
				disabled={history.length === 0}
				class="{toggleClass(false)} disabled:opacity-50"
			>
				Undo tap
			</button>
			<button
				type="button"
				onclick={() => edit(null)}
				disabled={!points}
				class="{toggleClass(false)} disabled:opacity-50"
			>
				Start over
			</button>
			<p class="ml-auto text-xs text-surface-500 dark:text-surface-300" aria-live="polite">
				<span data-testid="tab-sync-status">
					{#if !points}
						Not lined up yet
					{:else}
						Lined up at {points.length}
						{points.length === 1 ? 'point' : 'points'}{saveState === 'saving'
							? ' · Saving…'
							: saveState === 'saved'
								? ' · Saved for the band'
								: saveState === 'failed'
									? ' · Couldn’t save'
									: ''}
					{/if}
				</span>
			</p>
		</div>
	</div>
{/snippet}

<style>
	/* alphaTab's own elements. The beat cursor and the notes it's playing are live, so
	   they get the Limelight; a selection is just something you chose, so it's copper. */
	.tab-player {
		--tab-live: var(--color-neon-600);
	}
	:global(.dark) .tab-player {
		--tab-live: var(--color-neon-400);
	}
	.tab-player :global(.at-cursor-bar) {
		background: color-mix(in srgb, var(--tab-live) 10%, transparent);
	}
	.tab-player :global(.at-cursor-beat) {
		background: var(--tab-live);
		width: 3px;
	}
	.tab-player :global(.at-selection div) {
		background: color-mix(in srgb, var(--color-accent-hot) 25%, transparent);
	}
	.tab-player :global(.at-highlight *) {
		fill: var(--tab-live);
		stroke: var(--tab-live);
	}
</style>
