<script lang="ts">
	import { memberName } from '#lib/utils/memberName.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import Digits from '#lib/components/ui/Digits.svelte';
	import { untrack } from 'svelte';
	import LiveWaveform from '#lib/components/ideas/LiveWaveform.svelte';
	import RecorderPanel from '#lib/components/ideas/RecorderPanel.svelte';
	import TakeEditor from '#lib/components/ideas/TakeEditor.svelte';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import type { Take } from '#lib/utils/takes.js';
	import { enhance } from '$app/forms';
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { markDemoRead } from '#lib/stores/notifications.svelte.js';
	import { flipReaction } from '#lib/utils/reactions.js';
	import WaveformPlayer from '#lib/components/tracks/WaveformPlayer.svelte';
	import VersionSwitcher from '#lib/components/tracks/VersionSwitcher.svelte';
	import TrackUploadForm from '#lib/components/tracks/TrackUploadForm.svelte';
	import RiffDeck, { type DeckCard } from '#lib/components/tracks/RiffDeck.svelte';
	import { focusAndSelect } from '#lib/components/rig/rigNames.js';
	import CommentForm from '#lib/components/tracks/CommentForm.svelte';
	import CommentList, { type EnrichedComment } from '#lib/components/tracks/CommentList.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';

	let { data } = $props();

	let bandId = $derived(data.band.id);

	// Bandmates who can be tagged: everyone in the band with a name to write, but not
	// the one writing
	let taggable = $derived(
		data.memberIds
			.filter((id) => id !== data.currentUserId)
			.flatMap((id) => {
				const name = data.profiles[id]?.display_name?.trim();
				return name ? [{ id, name }] : [];
			})
	);

	// Opening a demo is reading what was said on it, so its notifications are done with
	let demoId = $derived(data.track.id);
	$effect(() => {
		void markDemoRead(demoId);
	});

	// A notification's link names the comment it's about: bring that one into view.
	// Once per link, or every reload of the page's data would scroll back to it.
	let shownComment: string | null = null;
	$effect(() => {
		const wanted = page.url.searchParams.get('comment');
		if (!wanted || wanted === shownComment || !commentList) return;
		if (!data.comments.some((comment) => comment.id === wanted)) return;
		shownComment = wanted;
		commentList.scrollToComment(wanted);
	});

	// What's in the console: a riff picked from the deck, or the version
	let riff = $derived(data.selectedRiff);
	let onAir = $derived(data.selectedRiff ?? data.selectedVersion);

	// Every load mints a new signed URL for the same file, and any comment action
	// reruns the load. WaveformPlayer rebuilds itself when its URL changes, so give
	// it a source that only changes when the audio really should: a different
	// version or riff, or a fresh link after a playback error.
	function playerSource() {
		const item = data.selectedRiff ?? data.selectedVersion;
		return {
			itemId: item.id,
			url: data.signedUrl,
			peaks: item.waveform_peaks,
			duration: item.duration_seconds
		};
	}
	// svelte-ignore state_referenced_locally
	let source = $state.raw(playerSource());
	let wantFreshUrl = false;
	let carryOn = false;

	$effect.pre(() => {
		const next = playerSource();
		untrack(() => {
			if (next.itemId !== source.itemId || wantFreshUrl) {
				// Flipping the deck while it plays carries on playing the next card
				carryOn = playing && next.itemId !== source.itemId;
				source = next;
				wantFreshUrl = false;
				// A new player is on its way: this page's transport waits for it
				playerReady = false;
				playing = false;
			}
		});
	});

	// The transport and readings are this page's own, set into the console under the
	// waveform. The player says when it's ready and whether it's going.
	let playerReady = $state(false);
	let playing = $state(false);
	let measuredLength = $state(0);
	let length = $derived(onAir.duration_seconds ?? measuredLength);

	const stepButton =
		'focus-live flex h-10 w-10 items-center justify-center rounded-lg border border-surface-300 text-surface-700 transition-colors duration-150 hover:bg-surface-100 disabled:opacity-40 disabled:hover:bg-transparent dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700';

	const shortDate = (iso: string) =>
		new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	let showVersionForm = $state(false);
	let showRiffForm = $state(false);
	/** Add a riff by recording one here, or by picking a file */
	let riffBy = $state<'record' | 'upload'>('record');
	/** The take recorded in Add a riff, being trimmed and named before it goes up */
	let riffTake = $state<Take | null>(null);
	let seenKept = untrack(() => recorder.kept);
	let renaming = $state(false);
	let riffName = $state('');
	let currentTime = $state(0);
	let replyTo = $state<EnrichedComment | null>(null);

	let player: WaveformPlayer | undefined = $state();
	let commentList: CommentList | undefined = $state();
	let confirmDialog: ConfirmDialog;
	let toast: Toast;
	let deleteCommentForm: HTMLFormElement;
	let deleteCommentInput: HTMLInputElement;
	let deleteTrackForm: HTMLFormElement;

	let uploaderProfile = $derived.by(() => {
		const by = riff ? riff.recorded_by : data.selectedVersion.uploaded_by;
		return by ? (data.profiles[by] ?? null) : null;
	});
	let uploadedLabel = $derived(
		new Date(onAir.created_at).toLocaleDateString(undefined, {
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		})
	);
	let canDeleteTrack = $derived(data.currentUserId === data.track.created_by || data.isOwner);
	// A riff is its player's to rename or remove, and the band owner's
	let canEditRiff = $derived(!!riff && (riff.recorded_by === data.currentUserId || data.isOwner));

	// The deck: the demo as it's being listened to, then the riffs as they were added
	let deck = $derived<DeckCard[]>([
		{
			id: data.selectedVersion.id,
			href: `?version=${data.selectedVersion.version_number}`,
			kicker: `Demo · v${data.selectedVersion.version_number}`,
			name: data.track.title,
			by: memberName(
				data.selectedVersion.uploaded_by ? data.profiles[data.selectedVersion.uploaded_by] : null
			),
			seconds: data.selectedVersion.duration_seconds,
			peaks: data.demoCardPeaks,
			comments: data.commentCounts[data.selectedVersion.id] ?? 0
		},
		...data.riffs.map((each, i) => ({
			id: each.id,
			href: `?riff=${each.id}`,
			kicker: `Riff ${i + 1}`,
			name: each.name,
			by: memberName(each.recorded_by ? data.profiles[each.recorded_by] : null),
			seconds: each.duration_seconds,
			peaks: each.waveform_peaks,
			comments: data.commentCounts[each.id] ?? 0
		}))
	]);
	let isLatestVersion = $derived(
		data.selectedVersion.version_number === Math.max(...data.versions.map((v) => v.version_number))
	);

	// Waveform markers: top-level timestamped comments on the selected version.
	// The marker most recently passed by the playhead is the live one — it lights
	// up in step with the highlighted comment in the list below.
	let markers = $derived.by(() => {
		const base = data.comments
			.filter((c) => c.parent_id === null && c.timestamp_seconds !== null)
			.map((c) => ({
				id: c.id,
				time: c.timestamp_seconds ?? 0,
				label: c.body.length > 60 ? `${c.body.slice(0, 60)}...` : c.body
			}));
		let activeId: string | null = null;
		let activeTime = -1;
		for (const m of base) {
			if (m.time <= currentTime && m.time >= activeTime) {
				activeId = m.id;
				activeTime = m.time;
			}
		}
		return base.map((m) => ({ ...m, active: m.id === activeId }));
	});

	function seekTo(time: number) {
		player?.seekTo(time);
	}

	// Stepping between pinned comments. Going back, a comment just passed counts as
	// where you are, so a second press reaches the one before it.
	let commentTimes = $derived(markers.map((marker) => marker.time).sort((a, b) => a - b));
	let nextComment = $derived(commentTimes.find((time) => time > currentTime + 0.25));
	let previousComment = $derived(commentTimes.findLast((time) => time < currentTime - 1));

	function stepComment(direction: 1 | -1) {
		const target = direction === 1 ? nextComment : previousComment;
		if (target !== undefined) seekTo(target);
	}

	// Space toggles playback from anywhere on the page except form fields and
	// other controls (where Space already means something)
	function handlePageKeydown(e: KeyboardEvent) {
		if (e.key !== ' ' || e.defaultPrevented) return;
		const target = e.target as HTMLElement | null;
		if (target?.closest('input, textarea, select, button, a, [role="slider"], dialog')) return;
		e.preventDefault();
		player?.playPause();
	}

	function handleVersionUploaded(result: { versionNumber?: number }) {
		showVersionForm = false;
		toast.show(`Version ${result.versionNumber} uploaded`, { variant: 'success' });
		goto(`?version=${result.versionNumber}`, { reset: false, refreshAll: true });
	}

	function handleRiffAdded(result: { riffId?: string }) {
		showRiffForm = false;
		toast.show('Riff added', { variant: 'success' });
		goto(result.riffId ? `?riff=${result.riffId}` : '?', { reset: false, refreshAll: true });
	}

	function openRiffForm() {
		showVersionForm = false;
		showRiffForm = true;
	}

	// A take kept while Add a riff is open is the one to add. One kept before it
	// opened (on Ideas, or the Rig page) isn't.
	$effect(() => {
		const kept = recorder.kept;
		untrack(() => {
			if (kept === seenKept) return;
			seenKept = kept;
			if (showRiffForm && recorder.last?.owner === data.currentUserId) riffTake = recorder.last;
		});
	});

	function handleTakeAdded(take: Take) {
		const sent = take.sent.at(-1);
		riffTake = null;
		handleRiffAdded({ riffId: sent?.riffId });
	}

	function startRenameRiff() {
		if (!riff) return;
		riffName = riff.name;
		renaming = true;
	}

	async function renameRiff() {
		if (!renaming || !riff) return;
		renaming = false;
		const name = riffName.trim();
		if (!name || name === riff.name) return;
		const body = new FormData();
		body.set('riff_id', riff.id);
		body.set('name', name);
		const response = await fetch('?/renameRiff', {
			method: 'POST',
			body
		}).catch(() => null);
		if (!response?.ok) {
			toast.show('Could not rename that riff', { variant: 'error' });
			return;
		}
		await refreshAll();
	}

	async function removeRiff() {
		if (!riff) return;
		const gone = riff;
		const confirmed = await confirmDialog.confirm(
			`Remove ${gone.name}?`,
			'The riff and what was said about it are deleted for the whole band.',
			{ confirmLabel: 'Remove' }
		);
		if (!confirmed) return;
		const body = new FormData();
		body.set('riff_id', gone.id);
		const response = await fetch('?/deleteRiff', {
			method: 'POST',
			body
		}).catch(() => null);
		if (!response?.ok) {
			toast.show('Could not remove that riff', { variant: 'error' });
			return;
		}
		toast.show(`Removed ${gone.name}`, { variant: 'success' });
		await goto(`?version=${data.selectedVersion.version_number}`, {
			reset: false,
			refreshAll: true
		});
	}

	// Reactions change on the spot and are written behind: a tap that waited on the
	// server would feel broken. What the page was loaded with is the truth again after
	// any reload, and a write that fails is put back.
	// svelte-ignore state_referenced_locally
	let reactions = $state(data.reactions);
	$effect(() => {
		reactions = data.reactions;
	});

	// Writes go one at a time, in the order they were tapped: a quick second tap on the
	// same emoji must not reach the table before the first has landed
	let reactionWrites: Promise<void> = Promise.resolve();

	function handleReact(comment: EnrichedComment, emoji: string) {
		const flip = { comment_id: comment.id, user_id: data.currentUserId, emoji };
		const mine = reactions.some(
			(row) =>
				row.comment_id === flip.comment_id && row.user_id === flip.user_id && row.emoji === emoji
		);
		reactions = flipReaction(reactions, flip);

		reactionWrites = reactionWrites.then(async () => {
			const table = data.supabase.from('track_comment_reactions');
			const { error: writeError } = mine
				? await table
						.delete()
						.eq('comment_id', flip.comment_id)
						.eq('user_id', flip.user_id)
						.eq('emoji', emoji)
				: await table.insert(flip);
			if (writeError) {
				// Flipped back, not restored from a copy: other taps may have landed since
				reactions = flipReaction(reactions, flip);
				toast.show('Could not save that reaction', { variant: 'error' });
			}
		});
	}

	async function handleDeleteComment(comment: EnrichedComment) {
		const confirmed = await confirmDialog.confirm(
			'Delete comment',
			'Are you sure you want to delete this comment? Replies will be deleted too.'
		);
		if (confirmed) {
			deleteCommentInput.value = comment.id;
			deleteCommentForm.requestSubmit();
		}
	}

	async function handleDeleteTrack() {
		const confirmed = await confirmDialog.confirm(
			'Delete demo',
			`Are you sure you want to delete "${data.track.title}"? All versions and comments will be deleted. This cannot be undone.`
		);
		if (confirmed) {
			deleteTrackForm.requestSubmit();
		}
	}

	// Refresh the signed URL once (the common case: it expired mid-session).
	// If the same version errors again the audio itself is the problem —
	// fall back to the static error panel instead of looping reload → error.
	let retriedVersionId = $state<string | null>(null);
	let failedVersionId = $state<string | null>(null);

	function handlePlayerError() {
		if (retriedVersionId !== onAir.id) {
			retriedVersionId = onAir.id;
			toast.show('Playback session expired. Reloading.', { variant: 'error' });
			wantFreshUrl = true;
			refreshAll();
		} else {
			failedVersionId = onAir.id;
		}
	}

	let audioFailed = $derived(failedVersionId === onAir.id);
</script>

<svelte:head>
	<title>{data.track.title} · {data.band.name}</title>
</svelte:head>

<svelte:window onkeydown={handlePageKeydown} />

<div class="page-frame">
	<!-- Header -->
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			<a
				href="/bands/{bandId}/demos"
				class="hit-44 focus-live rounded text-sm text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-200"
			>
				&larr; Demos
			</a>
			<h1 class="mt-1 font-display text-3xl text-surface-900 dark:text-surface-100">
				{data.track.title}
			</h1>
			{#if data.track.description}
				<p class="mt-1 max-w-prose text-sm text-surface-500 dark:text-surface-300">
					{data.track.description}
				</p>
			{/if}
		</div>

		<div class="flex items-center gap-2">
			<!-- Wider screens switch versions from the list beside the feedback -->
			{#if data.versions.length > 1}
				<div class="xl:hidden">
					<VersionSwitcher
						versions={data.versions}
						selected={data.selectedVersion.version_number}
					/>
				</div>
			{/if}
			<button
				onclick={() => (showRiffForm ? (showRiffForm = false) : openRiffForm())}
				aria-expanded={showRiffForm}
				class="rounded-lg border border-accent-300 bg-accent-100 px-3 py-1.5 text-sm font-semibold text-accent-800 hover:bg-accent-200 dark:border-accent-600 dark:bg-accent-800/50 dark:text-accent-200 dark:hover:bg-accent-800"
			>
				+ Riff
			</button>
			<button
				onclick={() => {
					showRiffForm = false;
					showVersionForm = !showVersionForm;
				}}
				class="rounded-lg bg-accent-500 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
			>
				+ Version
			</button>
			{#if canDeleteTrack}
				<button
					onclick={handleDeleteTrack}
					aria-label="Delete demo"
					class="rounded-lg border border-surface-300 px-3 py-1.5 text-sm font-medium text-danger-600 hover:bg-danger-50 dark:border-surface-600 dark:text-danger-300 dark:hover:bg-danger-900/20"
				>
					Delete
				</button>
			{/if}
		</div>
	</div>

	{#if showVersionForm}
		<div class="mt-4">
			<TrackUploadForm
				{bandId}
				trackId={data.track.id}
				supabase={data.supabase}
				action="?/uploadVersion"
				onsuccess={handleVersionUploaded}
				oncancel={() => (showVersionForm = false)}
			/>
		</div>
	{/if}

	{#if showRiffForm}
		<section
			aria-label="Add a riff"
			class="mt-4 rounded-xl border border-surface-200 bg-surface-50 p-4 md:p-5 dark:border-surface-700 dark:bg-surface-800"
			data-testid="add-riff"
		>
			<div class="flex flex-wrap items-start justify-between gap-3">
				<p class="max-w-prose text-sm text-surface-600 dark:text-surface-300">
					A riff sits beside the demo, not in place of it: a chorus idea, another intro, an answer
					to someone else's. Everyone in the band hears it and can comment.
				</p>
				<div
					role="group"
					aria-label="Add a riff by"
					class="grid grid-cols-2 gap-0.5 rounded-lg border border-surface-300 p-0.5 dark:border-surface-600"
				>
					{#each [{ value: 'record', label: 'Record' }, { value: 'upload', label: 'Upload a file' }] as const as each (each.value)}
						<button
							type="button"
							aria-pressed={riffBy === each.value}
							disabled={recorder.phase !== 'idle'}
							onclick={() => (riffBy = each.value)}
							class="focus-live min-h-10 rounded-md px-3 text-sm font-medium transition-colors duration-150 {riffBy ===
							each.value
								? 'bg-accent-500 text-white shadow-sm'
								: 'text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-700'}"
						>
							{each.label}
						</button>
					{/each}
				</div>
			</div>

			{#if riffBy === 'record'}
				<div
					class="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start"
				>
					<section aria-label="Recorder">
						<RecorderPanel owner={data.currentUserId} />
					</section>
					<div class="min-w-0">
						{#if recorder.phase !== 'idle'}
							<p class="text-sm font-medium text-surface-900 dark:text-surface-100">
								{recorder.recording ? 'Recording' : 'Keeping…'}
							</p>
							<div class="mt-2">
								<LiveWaveform />
							</div>
						{:else if riffTake}
							<div
								class="rounded-xl border border-surface-200 dark:border-surface-700"
								data-testid="riff-take"
							>
								<p class="px-4 pt-3 font-medium text-surface-900 dark:text-surface-100">
									{riffTake.name}
								</p>
								{#key riffTake.id}
									<TakeEditor
										take={riffTake}
										bands={[{ id: bandId, name: data.band.name }]}
										supabase={data.supabase}
										target={{
											bandId,
											bandName: data.band.name,
											trackId: data.track.id,
											title: data.track.title
										}}
										onchange={(take) => (riffTake = take)}
										onsent={handleTakeAdded}
									/>
								{/key}
							</div>
						{:else}
							<p class="max-w-prose text-sm text-surface-600 dark:text-surface-300">
								Hit Record and play it. You can crop it and name it before it goes up, and it's kept
								in Ideas on this device too.
							</p>
						{/if}
					</div>
				</div>
			{:else}
				<div class="mt-4">
					<TrackUploadForm
						{bandId}
						trackId={data.track.id}
						riff
						supabase={data.supabase}
						action="?/addRiff"
						onsuccess={handleRiffAdded}
						oncancel={() => (showRiffForm = false)}
					/>
				</div>
			{/if}
		</section>
	{/if}

	<RiffDeck cards={deck} selectedId={onAir.id} {playing} onadd={openRiffForm} />

	{#if !riff && !isLatestVersion}
		<p
			class="mt-4 rounded-lg bg-surface-100 px-3 py-2 text-sm text-surface-600 dark:bg-surface-800 dark:text-surface-300"
		>
			You're listening to an older version. Comments below belong to v{data.selectedVersion
				.version_number}.
		</p>
	{/if}

	<!-- The console: the waveform over its transport and readings. On wider screens it
	     stays put while the feedback scrolls under it, so a comment and the moment it's
	     about are on screen together. The band behind it is the page's own colour. -->
	<div
		class="z-20 -mx-4 mt-2 bg-surface-50 px-4 pt-2 pb-3 md:sticky md:top-0 md:-mx-8 md:px-8 dark:bg-surface-950"
	>
		<section
			aria-label="Player"
			class="rounded-xl border border-surface-200 bg-surface-50 shadow-md dark:border-surface-700 dark:bg-surface-800"
		>
			{#if source.url && !audioFailed}
				<!-- Room under the waveform for the comment markers that hang below it -->
				<div class="px-4 pt-4 pb-6">
					{#key source.itemId}
						<WaveformPlayer
							bind:this={player}
							url={source.url}
							peaks={source.peaks}
							duration={source.duration}
							{markers}
							bare
							height={112}
							transport={false}
							readout={false}
							ontimeupdate={(t) => (currentTime = t)}
							onmarkerclick={(id) => commentList?.scrollToComment(id)}
							onloaderror={handlePlayerError}
							onready={() => {
								playerReady = true;
								measuredLength = player?.getDuration() ?? 0;
								if (carryOn) {
									carryOn = false;
									player?.playPause();
								}
							}}
							onplaystatechange={(now) => (playing = now)}
						/>
					{/key}
				</div>

				<div
					class="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-surface-200 px-4 py-3 dark:border-surface-700"
				>
					<button
						type="button"
						onclick={() => player?.playPause()}
						disabled={!playerReady}
						aria-label={playing ? 'Pause' : 'Play'}
						class="focus-live flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-500 text-white shadow-sm transition-colors duration-150 hover:bg-accent-600 disabled:opacity-50"
					>
						{#if playing}
							<svg
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="currentColor"
								aria-hidden="true"
							>
								<rect x="6" y="4" width="4" height="16" rx="1" />
								<rect x="14" y="4" width="4" height="16" rx="1" />
							</svg>
						{:else}
							<svg
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="currentColor"
								aria-hidden="true"
							>
								<path
									d="M8 5.14v13.72a1 1 0 001.5.86l11-6.86a1 1 0 000-1.72l-11-6.86a1 1 0 00-1.5.86z"
								/>
							</svg>
						{/if}
					</button>

					<!-- Readings in the TimingBar's idiom: the position is the one that moves, so
					     it's the one that lights while it does -->
					<dl class="flex items-end gap-5">
						<div>
							<dt class="text-label text-surface-500 uppercase dark:text-surface-300">Position</dt>
							<dd
								data-testid="demo-position"
								class="mt-0.5 font-display text-2xl leading-none font-bold {playing
									? 'text-accent-600 dark:text-accent-hot'
									: 'text-surface-900 dark:text-surface-100'}"
							>
								<Digits value={formatDuration(Math.round(currentTime))} />
							</dd>
						</div>
						<div>
							<dt class="text-label text-surface-500 uppercase dark:text-surface-300">Length</dt>
							<dd
								class="mt-0.5 font-display text-2xl leading-none font-bold text-surface-500 dark:text-surface-300"
							>
								{formatDuration(Math.round(length))}
							</dd>
						</div>
					</dl>

					{#if markers.length > 0}
						<!-- From one pinned comment to the next, the way a DAW steps through markers -->
						<div class="flex items-center gap-1">
							<button
								type="button"
								onclick={() => stepComment(-1)}
								disabled={!playerReady || previousComment === undefined}
								aria-label="Previous comment"
								title="Previous comment"
								class={stepButton}
							>
								<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
									<path
										d="M11.5 3.5 6 8l5.5 4.5M4 3.5v9"
										stroke="currentColor"
										stroke-width="1.5"
										stroke-linecap="round"
										stroke-linejoin="round"
									/>
								</svg>
							</button>
							<button
								type="button"
								onclick={() => stepComment(1)}
								disabled={!playerReady || nextComment === undefined}
								aria-label="Next comment"
								title="Next comment"
								class={stepButton}
							>
								<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
									<path
										d="M4.5 3.5 10 8l-5.5 4.5M12 3.5v9"
										stroke="currentColor"
										stroke-width="1.5"
										stroke-linecap="round"
										stroke-linejoin="round"
									/>
								</svg>
							</button>
						</div>
					{/if}

					{#if riff}
						<div
							class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 text-right text-xs text-surface-500 dark:text-surface-300"
							data-testid="on-air"
						>
							<span
								class="rounded-full bg-accent-100 px-2 py-0.5 font-semibold text-accent-700 dark:bg-accent-900/30 dark:text-accent-400"
								>Riff</span
							>
							{#if renaming}
								<input
									type="text"
									maxlength="80"
									aria-label="Name for {riff.name}"
									bind:value={riffName}
									use:focusAndSelect
									onblur={renameRiff}
									onkeydown={(e) => {
										if (e.key === 'Enter') void renameRiff();
										if (e.key === 'Escape') renaming = false;
									}}
									class="focus-live min-h-8 w-48 rounded-md border border-surface-300 bg-surface-50 px-2 text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-100"
								/>
							{:else}
								<span class="font-medium text-surface-700 dark:text-surface-200">{riff.name}</span>
							{/if}
							<span>&middot; played by {memberName(uploaderProfile)} &middot; {uploadedLabel}</span>
							{#if canEditRiff && !renaming}
								<button
									type="button"
									onclick={startRenameRiff}
									class="focus-live rounded px-1.5 py-0.5 font-medium text-accent-700 hover:bg-surface-100 dark:text-accent-300 dark:hover:bg-surface-700"
									aria-label="Rename {riff.name}"
								>
									Rename
								</button>
								<button
									type="button"
									onclick={removeRiff}
									class="focus-live rounded px-1.5 py-0.5 font-medium text-danger-600 hover:bg-danger-50 dark:text-danger-300 dark:hover:bg-danger-900/20"
									aria-label="Remove {riff.name}"
								>
									Remove
								</button>
							{/if}
						</div>
					{:else}
						<p
							class="ml-auto min-w-0 text-right text-xs text-balance text-surface-500 dark:text-surface-300"
							data-testid="on-air"
						>
							<span
								class="mr-1 rounded-full bg-accent-100 px-2 py-0.5 font-semibold text-accent-700 dark:bg-accent-900/30 dark:text-accent-400"
								>v{data.selectedVersion.version_number}</span
							>
							{data.selectedVersion.file_name}
							&middot; uploaded by {memberName(uploaderProfile)}
							&middot; {uploadedLabel}
						</p>
					{/if}
				</div>
			{:else}
				<p class="p-6 text-center text-sm text-surface-500 dark:text-surface-300">
					Could not load audio for this {riff ? 'riff' : 'version'}. Try refreshing the page.
				</p>
			{/if}
		</section>
	</div>

	<!-- The work on the left, a rail on the right, as on every other page of the app -->
	<div
		class="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start"
	>
		<section aria-labelledby="feedback-heading" class="min-w-0">
			<div class="flex items-baseline gap-3">
				<h2
					id="feedback-heading"
					class="font-display text-xl text-surface-900 dark:text-surface-100"
				>
					Feedback
				</h2>
				{#if data.comments.length > 0}
					<span class="text-sm text-surface-500 dark:text-surface-300">
						{data.comments.length}
						{data.comments.length === 1 ? 'comment' : 'comments'}
					</span>
				{/if}
			</div>
			{#if riff}
				<p class="mt-1 text-sm text-surface-500 dark:text-surface-300">
					On {riff.name}
				</p>
			{/if}
			<div class="mt-3">
				{#key onAir.id}
					<CommentForm
						versionId={data.selectedVersion.id}
						riffId={riff?.id ?? null}
						{currentTime}
						{replyTo}
						members={taggable}
						oncancelreply={() => (replyTo = null)}
						onposted={() => {
							replyTo = null;
							toast.show('Comment posted', { variant: 'success' });
						}}
					/>
				{/key}
			</div>
			<div class="mt-4">
				<CommentList
					bind:this={commentList}
					comments={data.comments}
					profiles={data.profiles}
					currentUserId={data.currentUserId}
					isOwner={data.isOwner}
					{currentTime}
					onseek={seekTo}
					onreply={(c) => (replyTo = c)}
					{reactions}
					onreact={handleReact}
					ondelete={handleDeleteComment}
				/>
			</div>
		</section>

		<aside class="flex min-w-0 flex-col gap-4">
			<section aria-labelledby="versions-heading">
				<h2
					id="versions-heading"
					class="font-display text-lg font-semibold text-surface-900 dark:text-surface-100"
				>
					Versions
				</h2>
				<!-- Each take keeps its own comments, so the count says where the talk is -->
				<ol
					class="mt-2 divide-y divide-surface-200 overflow-hidden rounded-xl border border-surface-200 bg-surface-50 dark:divide-surface-700 dark:border-surface-700 dark:bg-surface-800"
				>
					{#each data.versions as version (version.id)}
						{@const current = !riff && version.id === data.selectedVersion.id}
						{@const said = data.commentCounts[version.id] ?? 0}
						<li>
							<a
								href="?version={version.version_number}"
								data-sveltekit-reset="false"
								aria-current={current ? 'true' : undefined}
								class="focus-inset flex min-h-13 items-center gap-3 px-4 py-2.5 transition-[background-color] duration-150 {current
									? 'bg-surface-100 dark:bg-surface-700/60'
									: 'hover:bg-surface-100 dark:hover:bg-surface-700/40'}"
							>
								<span
									class="flex h-7 min-w-9 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-bold {current
										? 'bg-accent-500 text-white'
										: 'bg-accent-100 text-accent-700 dark:bg-accent-900/30 dark:text-accent-400'}"
								>
									v{version.version_number}
								</span>
								<span class="min-w-0 flex-1">
									<span
										class="block truncate text-sm font-medium text-surface-900 dark:text-surface-100"
									>
										{version.file_name}
									</span>
									<span class="block truncate text-xs text-surface-500 dark:text-surface-300">
										{memberName(version.uploaded_by ? data.profiles[version.uploaded_by] : null)}
										&middot; {shortDate(version.created_at)}{current ? ' · listening' : ''}
									</span>
								</span>
								{#if said > 0}
									<span
										class="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-surface-700 dark:text-surface-200"
									>
										<svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" aria-hidden="true">
											<path
												d="M2.5 4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8l-3 2.5v-2.5h-.5a2 2 0 0 1-2-2v-4Z"
												stroke="currentColor"
												stroke-width="1.3"
												stroke-linejoin="round"
											/>
										</svg>
										{said}<span class="sr-only"> {said === 1 ? 'comment' : 'comments'}</span>
									</span>
								{/if}
							</a>
						</li>
					{/each}
				</ol>
			</section>

			<!-- The shed screen: this demo with loop, speed and the metronome -->
			<a
				href="/demos/{data.track.id}/practice?from=/bands/{bandId}/demos/{data.track.id}"
				class="focus-live inline-flex min-h-11 items-center justify-center rounded-lg border border-surface-300 px-4 text-sm font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700"
			>
				Practice this demo
			</a>
		</aside>
	</div>
</div>

<ConfirmDialog bind:this={confirmDialog} />
<Toast bind:this={toast} />

<!-- Hidden delete comment form -->
<form
	bind:this={deleteCommentForm}
	method="POST"
	action="?/deleteComment"
	class="hidden"
	use:enhance={() => {
		return async ({ result, update }) => {
			if (result.type === 'success') {
				toast.show('Comment deleted', { variant: 'success' });
				// Stay on the version or riff that was open
				await update({ navigate: false });
			} else if (result.type === 'failure') {
				toast.show('Failed to delete comment', { variant: 'error' });
			}
		};
	}}
>
	<input bind:this={deleteCommentInput} type="hidden" name="comment_id" value="" />
</form>

<!-- Hidden delete track form -->
<form
	bind:this={deleteTrackForm}
	method="POST"
	action="?/deleteTrack"
	class="hidden"
	use:enhance={() => {
		return async ({ result, update }) => {
			if (result.type === 'redirect') {
				await update();
			} else if (result.type === 'failure') {
				toast.show('Failed to delete demo', { variant: 'error' });
			}
		};
	}}
></form>
