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
	import { getTakeAudio, updateTake } from '#lib/utils/takeStore.js';
	import {
		clampTrim,
		takeFileName,
		takeSeconds,
		wavBlob,
		type Take,
		type TakeRange
	} from '#lib/utils/takes.js';

	/**
	 * One take, opened: listen to it, choose the part worth keeping, and send it to a
	 * band or save it as a file. The player is the practice one, so its loop region is
	 * the trim: drag across the waveform, or set each end at the playhead. Nothing is
	 * cut from the take itself. The trim is where a sent or saved copy starts and ends.
	 *
	 * Sending is the Demos upload with a file made from the take handed to it, so a
	 * take goes through the same compression, storage and checks as a picked file.
	 */
	let {
		take,
		bands,
		supabase,
		bandId = null,
		folderId = null,
		onchange,
		onsent
	}: {
		take: Take;
		bands: { id: string; name: string }[];
		supabase: SupabaseClient;
		/** The band this page was opened for, from its Demos */
		bandId?: string | null;
		/** And the folder that was open there */
		folderId?: string | null;
		onchange: (take: Take) => void;
		onsent: (take: Take, band: { id: string; name: string }, trackId: string) => void;
	} = $props();

	const LAST_BAND_KEY = 'ideas:band:v1';
	/** How loud takes play back here: one setting for them all, kept in this browser */
	const VOLUME_KEY = 'ideas:take-volume:v1';

	let pcm = $state.raw<Int16Array<ArrayBuffer> | null>(null);
	let url = $state<string | null>(null);
	let missing = $state(false);
	let player = $state<WaveformPlayer>();
	let ready = $state(false);
	// svelte-ignore state_referenced_locally
	let trim = $state<TakeRange | null>(take.trim);
	let sending = $state(false);
	let chosenBand = $state('');
	let volume = $state(1);

	let seconds = $derived(takeSeconds(take));
	let band = $derived(bands.find((each) => each.id === chosenBand) ?? null);
	// Only built once the send form is open: it's a copy of the whole take
	let file = $derived(
		pcm
			? new File([wavBlob(pcm, take.sampleRate, trim)], takeFileName(take.name), {
					type: 'audio/wav'
				})
			: null
	);

	onMount(() => {
		let gone = false;
		let made: string | null = null;
		void getTakeAudio(take.id)
			.then((audio) => {
				if (gone) return;
				if (!audio) {
					missing = true;
					return;
				}
				pcm = audio;
				made = URL.createObjectURL(wavBlob(audio, take.sampleRate));
				url = made;
			})
			.catch(() => {
				if (!gone) missing = true;
			});

		const heard = Number(localStorage.getItem(VOLUME_KEY) ?? '1');
		if (Number.isFinite(heard)) volume = Math.min(1, Math.max(0, heard));

		const remembered = localStorage.getItem(LAST_BAND_KEY);
		chosenBand =
			[bandId, remembered].find((id) => id && bands.some((each) => each.id === id)) ??
			bands[0]?.id ??
			'';

		return () => {
			gone = true;
			if (made) URL.revokeObjectURL(made);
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

	async function handleSent(result: { trackId: string }) {
		if (!band) return;
		const to = band;
		localStorage.setItem(LAST_BAND_KEY, to.id);
		sending = false;
		const saved = await updateTake(take.id, (current) => ({
			sent: [
				...current.sent,
				{ bandId: to.id, bandName: to.name, trackId: result.trackId, at: Date.now() }
			]
		})).catch(() => null);
		onsent(saved ?? take, to, result.trackId);
	}

	const stamp = (time: number) => formatDuration(Math.round(time));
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
			aria-label="Trim"
			class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-surface-200 pt-3 dark:border-surface-700"
		>
			<p
				class="min-w-0 flex-1 basis-56 text-sm text-surface-700 dark:text-surface-200"
				aria-live="polite"
				data-testid="take-trim"
			>
				{#if trim}
					Keeping {stamp(trim.start)} to {stamp(trim.end)}.
				{:else}
					Keeping all of it. Drag across the waveform to keep only a part.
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
					<button type="button" class={secondaryButton} onclick={() => setTrim(null)}>
						Keep it all
					</button>
				{/if}
			</div>
		</div>

		{#if sending && band && file}
			<div class="space-y-3">
				{#if bands.length > 1}
					<div>
						<label class={fieldLabel} for="take-band-{take.id}">Band</label>
						<select
							id="take-band-{take.id}"
							bind:value={chosenBand}
							class="focus-live mt-1 block min-h-11 w-full max-w-sm rounded-lg border border-surface-300 bg-surface-50 px-2 text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100"
						>
							{#each bands as each (each.id)}
								<option value={each.id}>{each.name}</option>
							{/each}
						</select>
					</div>
				{/if}
				<!-- A new form for each band: its storage path and action are the band's -->
				{#key band.id}
					<TrackUploadForm
						bandId={band.id}
						folderId={band.id === bandId ? folderId : null}
						{supabase}
						action="/bands/{band.id}/demos?/upload"
						source={file}
						initialTitle={take.name}
						uploadLabel="Send to {band.name}"
						onsuccess={handleSent}
						oncancel={() => (sending = false)}
					/>
				{/key}
				<p class="text-xs text-surface-500 dark:text-surface-300">
					It goes up as a new demo, as an MP3{trim ? ', trimmed' : ''}. Everyone in the band can
					hear it and comment.
				</p>
			</div>
		{:else}
			<div class="flex flex-wrap items-center gap-2">
				{#if bands.length > 0}
					<button type="button" class="{primaryButton} text-sm" onclick={() => (sending = true)}>
						Send to a band
					</button>
				{/if}
				<button type="button" class={secondaryButton} onclick={download}>Save as a file</button>
				{#if bands.length === 0}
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
