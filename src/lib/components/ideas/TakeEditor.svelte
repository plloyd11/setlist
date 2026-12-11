<script lang="ts">
	import { onMount } from 'svelte';
	import type { SupabaseClient } from '@supabase/supabase-js';
	import TrackUploadForm from '#lib/components/tracks/TrackUploadForm.svelte';
	import WaveformPlayer from '#lib/components/tracks/WaveformPlayer.svelte';
	import Knob from '#lib/components/ui/Knob.svelte';
	import {
		fieldLabel,
		primaryButton,
		secondaryButton
	} from '#lib/components/practice/practiceStyles.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { getTakeAudio, replaceTakeAudio, updateTake } from '#lib/utils/takeStore.js';
	import {
		clampTrim,
		cropTake,
		takeFileName,
		takeSeconds,
		wavBlob,
		type Take,
		type TakeRange
	} from '#lib/utils/takes.js';

	/**
	 * One take, opened: listen to it, chop it down to the part worth keeping, and send
	 * it to a band or save it as a file. The player is the practice one, so its loop
	 * region is the selection: drag across the waveform, or set each end at the
	 * playhead. Loop it hears whether a riff goes round cleanly. Crop cuts the take
	 * down to the selection for real, in this browser, and Undo crop puts back what
	 * was cut until the take is closed or cropped again. What's sent is the take as
	 * it stands.
	 *
	 * Sending is the Demos upload with a file made from the take handed to it, so a
	 * take goes through the same compression, storage and checks as a picked file. It
	 * goes up as a new demo, or as a riff in an existing demo's deck.
	 */
	let {
		take,
		bands,
		demos = [],
		supabase,
		bandId = null,
		folderId = null,
		demoId = null,
		target = null,
		onchange,
		onsent
	}: {
		take: Take;
		bands: { id: string; name: string }[];
		/** The bands' demos, for a take to join as a riff, most recently active first */
		demos?: { id: string; band_id: string; title: string }[];
		supabase: SupabaseClient;
		/** The band this page was opened for, from its Demos */
		bandId?: string | null;
		/** And the folder that was open there */
		folderId?: string | null;
		/** The demo this page was opened for: the take is headed for its deck */
		demoId?: string | null;
		/** Where a take can only go: this demo, as a riff (recording on the demo's page) */
		target?: { bandId: string; bandName: string; trackId: string; title: string } | null;
		onchange: (take: Take) => void;
		/** `demoTitle` is set when it went in as a riff on that demo */
		onsent: (
			take: Take,
			band: { id: string; name: string },
			trackId: string,
			demoTitle?: string
		) => void;
	} = $props();

	const LAST_BAND_KEY = 'ideas:band:v1';
	/** How loud takes play back here: one setting for them all, kept in this browser */
	const VOLUME_KEY = 'ideas:take-volume:v1';

	let pcm = $state.raw<Int16Array<ArrayBuffer> | null>(null);
	let url = $state<string | null>(null);
	/** The take as it was before the last crop: one step back, held only while it's open */
	let undo = $state.raw<{
		pcm: Int16Array<ArrayBuffer>;
		frames: number;
		peaks: number[] | null;
		trim: TakeRange | null;
	} | null>(null);
	let cropping = $state(false);
	let cropError = $state<string | null>(null);
	let looping = $state(false);
	let missing = $state(false);
	let player = $state<WaveformPlayer>();
	let ready = $state(false);
	// svelte-ignore state_referenced_locally
	let trim = $state<TakeRange | null>(take.trim);
	let sending = $state(false);
	let chosenBand = $state('');
	// svelte-ignore state_referenced_locally
	let sendAs = $state<'demo' | 'riff'>(target || demoId ? 'riff' : 'demo');
	// svelte-ignore state_referenced_locally
	let chosenDemo = $state(demoId ?? '');
	let volume = $state(1);

	let seconds = $derived(takeSeconds(take));
	let band = $derived(
		target
			? { id: target.bandId, name: target.bandName }
			: (bands.find((each) => each.id === chosenBand) ?? null)
	);
	let bandDemos = $derived(demos.filter((each) => each.band_id === band?.id));
	// The demo a riff goes onto: the one chosen, else the band's most recently active
	let demo = $derived(
		target
			? { id: target.trackId, band_id: target.bandId, title: target.title }
			: (bandDemos.find((each) => each.id === chosenDemo) ?? bandDemos[0] ?? null)
	);
	let asRiff = $derived(!!target || sendAs === 'riff');
	// Only built once the send form is open: it's a copy of the whole take
	let file = $derived(
		pcm
			? new File([wavBlob(pcm, take.sampleRate)], takeFileName(take.name), {
					type: 'audio/wav'
				})
			: null
	);

	/** Play this audio: the take as loaded, cropped, or put back */
	function showAudio(audio: Int16Array<ArrayBuffer>) {
		pcm = audio;
		if (url) URL.revokeObjectURL(url);
		url = URL.createObjectURL(wavBlob(audio, take.sampleRate));
	}

	onMount(() => {
		let gone = false;
		void getTakeAudio(take.id)
			.then((audio) => {
				if (gone) return;
				if (!audio) {
					missing = true;
					return;
				}
				showAudio(audio);
			})
			.catch(() => {
				if (!gone) missing = true;
			});

		const heard = Number(localStorage.getItem(VOLUME_KEY) ?? '1');
		if (Number.isFinite(heard)) volume = Math.min(1, Math.max(0, heard));

		const remembered = localStorage.getItem(LAST_BAND_KEY);
		const forDemo = demos.find((each) => each.id === demoId)?.band_id;
		chosenBand =
			[forDemo, bandId, remembered].find((id) => id && bands.some((each) => each.id === id)) ??
			bands[0]?.id ??
			'';

		return () => {
			gone = true;
			if (url) URL.revokeObjectURL(url);
		};
	});

	async function keepTrim(next: TakeRange | null) {
		trim = next;
		const saved = await updateTake(take.id, () => ({ trim: next })).catch(() => null);
		if (saved) onchange(saved);
	}

	/** The player's region moved, by a drag or by the buttons below */
	function handleRegion(region: TakeRange | null) {
		const next = clampTrim(region, seconds);
		if (next?.start === trim?.start && next?.end === trim?.end) return;
		void keepTrim(next);
	}

	function setTrim(range: TakeRange | null) {
		const next = clampTrim(range, seconds);
		// Kept first: the player only reports a region it has just made, and by then
		// handleRegion finds nothing has changed
		void keepTrim(next);
		player?.setLoop(next);
		if (!next) setLooping(false);
	}

	function setLooping(on: boolean) {
		looping = on;
		player?.setLoopEnabled(on);
	}

	/** Cut the take down to the selection, keeping what was there for Undo */
	async function crop() {
		if (!pcm || !trim || cropping) return;
		const cut = cropTake(pcm, take.sampleRate, trim);
		if (!cut) return;
		const before = {
			pcm,
			frames: take.frames,
			peaks: $state.snapshot(take.peaks),
			trim: $state.snapshot(trim)
		};
		await rewrite({ frames: cut.frames, peaks: cut.peaks, trim: null }, cut.pcm, before);
	}

	async function undoCrop() {
		if (!undo || cropping) return;
		const { pcm: audio, ...known } = undo;
		await rewrite(known, audio, null);
	}

	async function rewrite(
		change: { frames: number; peaks: number[] | null; trim: TakeRange | null },
		audio: Int16Array<ArrayBuffer>,
		nextUndo: typeof undo
	) {
		cropping = true;
		cropError = null;
		const saved = await replaceTakeAudio(take.id, change, audio).catch(() => null);
		cropping = false;
		if (!saved) {
			cropError = "Couldn't change the take in this browser. Try again.";
			return;
		}
		undo = nextUndo;
		trim = saved.trim;
		looping = false;
		// The player rebuilds for the new audio and says when it's ready
		ready = false;
		showAudio(audio);
		onchange(saved);
	}

	function startHere() {
		const at = player?.getCurrentTime() ?? 0;
		const end = trim && trim.end > at ? trim.end : seconds;
		setTrim({ start: at, end });
	}

	function endHere() {
		const at = player?.getCurrentTime() ?? seconds;
		const start = trim && trim.start < at ? trim.start : 0;
		setTrim({ start, end: at });
	}

	/** Only how it plays here: a sent or saved copy is the take as recorded */
	function setVolume(next: number) {
		volume = next;
		player?.setVolume(next);
		try {
			localStorage.setItem(VOLUME_KEY, String(next));
		} catch {
			// Blocked storage: it still holds for this visit
		}
	}

	function download() {
		if (!file) return;
		const href = URL.createObjectURL(file);
		const link = document.createElement('a');
		link.href = href;
		link.download = file.name;
		link.click();
		// The browser has the file by the time the click returns
		setTimeout(() => URL.revokeObjectURL(href), 1000);
	}

	async function handleSent(result: { trackId: string; riffId?: string }) {
		if (!band) return;
		const to = band;
		const onto = result.riffId ? demo : null;
		if (!target) localStorage.setItem(LAST_BAND_KEY, to.id);
		sending = false;
		const saved = await updateTake(take.id, (current) => ({
			sent: [
				...current.sent,
				{
					bandId: to.id,
					bandName: to.name,
					trackId: result.trackId,
					...(result.riffId && onto ? { riffId: result.riffId, demoTitle: onto.title } : {}),
					at: Date.now()
				}
			]
		})).catch(() => null);
		onsent(saved ?? take, to, result.trackId, onto?.title);
	}

	const stamp = (time: number) => formatDuration(Math.round(time));
	const selectField =
		'focus-live mt-1 block min-h-11 w-full max-w-sm rounded-lg border border-surface-300 bg-surface-50 px-2 text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100';
</script>

<div class="space-y-4 px-4 pt-1 pb-4">
	{#if missing}
		<p role="alert" class="text-sm text-danger-700 dark:text-danger-300">
			This take's audio isn't in this browser any more. Remove it and record it again.
		</p>
	{:else if url}
		<WaveformPlayer
			bind:this={player}
			{url}
			peaks={take.peaks}
			duration={seconds}
			practice
			bare
			onready={() => {
				ready = true;
				player?.setVolume(volume);
				if (trim) player?.setLoop(trim);
				player?.setLoopEnabled(looping);
			}}
			onregionchange={handleRegion}
		>
			{#snippet controls()}
				<Knob
					value={volume}
					label="Volume"
					format={(v) => `${Math.round(v * 100)}%`}
					onchange={setVolume}
				/>
			{/snippet}
		</WaveformPlayer>

		<div
			role="group"
			aria-label="Crop"
			class="space-y-2 border-t border-surface-200 pt-3 dark:border-surface-700"
		>
			<p
				class="text-sm text-surface-700 dark:text-surface-200"
				aria-live="polite"
				data-testid="take-trim"
			>
				{#if trim}
					Selected {stamp(trim.start)} to {stamp(trim.end)} ({stamp(trim.end - trim.start)}). Crop
					to keep just that.
				{:else if undo}
					Cropped to {stamp(seconds)}. Undo crop puts back what was cut.
				{:else}
					Drag across the waveform to pick the part to keep, then crop.
				{/if}
			</p>
			<div class="flex flex-wrap gap-2">
				<button type="button" class={secondaryButton} disabled={!ready} onclick={startHere}>
					Start here
				</button>
				<button type="button" class={secondaryButton} disabled={!ready} onclick={endHere}>
					End here
				</button>
				{#if trim}
					<button
						type="button"
						class={secondaryButton}
						aria-pressed={looping}
						disabled={!ready}
						onclick={() => setLooping(!looping)}
					>
						Loop it
					</button>
					<button
						type="button"
						class={secondaryButton}
						disabled={!ready || cropping}
						onclick={crop}
					>
						Crop
					</button>
					<button type="button" class={secondaryButton} onclick={() => setTrim(null)}>
						Clear
					</button>
				{/if}
				{#if undo}
					<button type="button" class={secondaryButton} disabled={cropping} onclick={undoCrop}>
						Undo crop
					</button>
				{/if}
			</div>
			{#if cropError}
				<p role="alert" class="text-sm text-danger-700 dark:text-danger-300">{cropError}</p>
			{/if}
		</div>

		{#if sending && band && file}
			<div class="space-y-3">
				{#if !target}
					<div class="flex flex-wrap items-end gap-3">
						{#if bands.length > 1}
							<div class="min-w-0 flex-1 basis-48">
								<label class={fieldLabel} for="take-band-{take.id}">Band</label>
								<select id="take-band-{take.id}" bind:value={chosenBand} class={selectField}>
									{#each bands as each (each.id)}
										<option value={each.id}>{each.name}</option>
									{/each}
								</select>
							</div>
						{/if}
						<div
							role="group"
							aria-label="Send as"
							class="grid grid-cols-2 gap-0.5 rounded-lg border border-surface-300 p-0.5 dark:border-surface-600"
						>
							{#each [{ value: 'demo', label: 'New demo' }, { value: 'riff', label: 'Riff on a demo' }] as const as each (each.value)}
								<button
									type="button"
									aria-pressed={sendAs === each.value}
									onclick={() => (sendAs = each.value)}
									class="focus-live min-h-10 rounded-md px-3 text-sm font-medium transition-colors duration-150 {sendAs ===
									each.value
										? 'bg-accent-500 text-white shadow-sm'
										: 'text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-700'}"
								>
									{each.label}
								</button>
							{/each}
						</div>
					</div>
					{#if asRiff}
						{#if demo}
							<div>
								<label class={fieldLabel} for="take-demo-{take.id}">Demo</label>
								<select
									id="take-demo-{take.id}"
									value={demo.id}
									onchange={(e) => (chosenDemo = e.currentTarget.value)}
									class={selectField}
								>
									{#each bandDemos as each (each.id)}
										<option value={each.id}>{each.title}</option>
									{/each}
								</select>
							</div>
						{:else}
							<p class="text-sm text-surface-600 dark:text-surface-300">
								{band.name} has no demos yet. Send this as a new demo, and riffs can join it.
							</p>
						{/if}
					{/if}
				{/if}
				<!-- A new form for each place it can go: its storage path and action are that place's -->
				{#if asRiff && demo}
					{#key `${band.id}:${demo.id}`}
						<TrackUploadForm
							bandId={band.id}
							trackId={demo.id}
							riff
							{supabase}
							action="/bands/{band.id}/demos/{demo.id}?/addRiff"
							source={file}
							initialTitle={take.name}
							uploadLabel="Add to {demo.title}"
							onsuccess={(result) => handleSent(result)}
							oncancel={() => (sending = false)}
						/>
					{/key}
					<p class="text-xs text-surface-500 dark:text-surface-300">
						It joins {demo.title}'s riffs as an MP3 of all {stamp(seconds)}{trim
							? '. Crop first to send only the part selected'
							: ''}. Everyone in {band.name} can hear it and comment.
					</p>
				{:else if !asRiff}
					{#key band.id}
						<TrackUploadForm
							bandId={band.id}
							folderId={band.id === bandId ? folderId : null}
							{supabase}
							action="/bands/{band.id}/demos?/upload"
							source={file}
							initialTitle={take.name}
							uploadLabel="Send to {band.name}"
							onsuccess={(result) => handleSent(result)}
							oncancel={() => (sending = false)}
						/>
					{/key}
					<p class="text-xs text-surface-500 dark:text-surface-300">
						It goes up as a new demo, as an MP3 of all {stamp(seconds)}{trim
							? '. Crop first to send only the part selected'
							: ''}. Everyone in the band can hear it and comment.
					</p>
				{:else}
					<button type="button" class={secondaryButton} onclick={() => (sending = false)}>
						Cancel
					</button>
				{/if}
			</div>
		{:else}
			<div class="flex flex-wrap items-center gap-2">
				{#if target}
					<button type="button" class="{primaryButton} text-sm" onclick={() => (sending = true)}>
						Add to {target.title}
					</button>
				{:else if bands.length > 0}
					<button type="button" class="{primaryButton} text-sm" onclick={() => (sending = true)}>
						Send to a band
					</button>
				{/if}
				<button type="button" class={secondaryButton} onclick={download}>Save as a file</button>
				{#if bands.length === 0 && !target}
					<p class="text-sm text-surface-600 dark:text-surface-300">
						To send a take you need a band.
						<a
							href="/bands"
							class="focus-live rounded-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-300"
							>Start one, or join one</a
						>.
					</p>
				{/if}
			</div>
		{/if}
	{:else}
		<!-- The audio is on its way out of IndexedDB -->
		<div class="h-24"></div>
	{/if}
</div>
