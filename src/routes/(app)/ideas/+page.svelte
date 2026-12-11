<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import LiveWaveform from '#lib/components/ideas/LiveWaveform.svelte';
	import PracticeClock from '#lib/components/practice/PracticeClock.svelte';
	import { PracticeTracker } from '#lib/components/practice/practiceTracker.svelte.js';
	import RecorderPanel from '#lib/components/ideas/RecorderPanel.svelte';
	import TakeEditor from '#lib/components/ideas/TakeEditor.svelte';
	import {
		field,
		panel,
		panelRows,
		sectionHeading
	} from '#lib/components/practice/practiceStyles.js';
	import Digits from '#lib/components/ui/Digits.svelte';
	import { focusAndSelect, iconButton, rowAction } from '#lib/components/rig/rigNames.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import { deleteTake, listTakes, updateTake } from '#lib/utils/takeStore.js';
	import { nextTakeName, takeSeconds, type Take } from '#lib/utils/takes.js';

	/**
	 * Ideas: record a riff while it's fresh, then send it to a band's Demos. A take is
	 * kept in this browser (takeStore.ts) until it's sent, so this page is the only
	 * place it exists. The recorder is the app's one (recorder.svelte.ts): from the rig
	 * when it's on, or from a plain microphone.
	 *
	 * Time here is songwriting, on the practice clock like a shed screen's. Opening the
	 * page isn't writing: the clock starts with Record (or its own button), and a take
	 * being recorded keeps it from pausing for want of a key or a click.
	 */
	let { data } = $props();

	const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	const NAME_MAX = 80;

	let confirmDialog: ConfirmDialog;
	let toast: Toast;

	let owner = $derived(data.user?.id ?? '');
	// Opened from a band's Demos, it knows where a take is headed
	let bandId = $derived.by(() => {
		const id = page.url.searchParams.get('band');
		return id && data.bands.some((band) => band.id === id) ? id : null;
	});
	let folderId = $derived.by(() => {
		const id = page.url.searchParams.get('folder');
		return bandId && id && UUID_RE.test(id) ? id : null;
	});
	let forBand = $derived(data.bands.find((band) => band.id === bandId) ?? null);
	// Opened from a demo's riff deck, a take is headed there
	let forDemo = $derived.by(() => {
		const id = page.url.searchParams.get('demo');
		return (id && data.demos.find((demo) => demo.id === id && demo.band_id === bandId)) || null;
	});

	let mounted = $state(false);
	let takes = $state<Take[]>([]);
	/** False when this browser has nowhere to keep them (some private windows) */
	let canKeep = $state(true);
	let openId = $state<string | null>(null);
	let editing = $state<string | null>(null);
	let draft = $state('');

	async function load() {
		if (!owner) return;
		try {
			takes = await listTakes(owner);
			canKeep = true;
		} catch {
			canKeep = false;
		}
	}

	let tracker = $state<PracticeTracker | null>(null);

	onMount(() => {
		mounted = true;
		if (owner) {
			tracker = new PracticeTracker(
				owner,
				{ kind: 'songwriting', refId: null, label: 'Songwriting' },
				() => recorder.phase !== 'idle'
			);
			tracker.start();
		}
		return () => tracker?.stop();
	});

	// Record is the decision to write, as Start rehearsal is to rehearse
	$effect(() => {
		if (!recorder.recording) return;
		untrack(() => {
			if (tracker?.paused) tracker.togglePause();
		});
	});

	// A take that's stopped keeps its lane until it's in the list, so the row it
	// becomes takes the lane's place instead of the list closing up and opening again
	let landing = $state(false);
	let seenKept = untrack(() => recorder.kept);
	let laneShown = $derived(recorder.phase !== 'idle' || landing);

	// Every take kept, here or on the Rig page a moment ago, and the first read
	$effect(() => {
		const kept = recorder.kept;
		void owner;
		untrack(() => {
			if (kept !== seenKept) landing = true;
			seenKept = kept;
			void load().then(() => {
				landing = false;
				// Straight into the one just recorded, to hear it back
				if (recorder.last && takes.some((take) => take.id === recorder.last?.id)) {
					openId = recorder.last.id;
				}
			});
		});
	});

	function replace(next: Take) {
		takes = takes.map((take) => (take.id === next.id ? next : take));
	}

	function startRename(take: Take) {
		editing = take.id;
		draft = take.name;
	}

	async function rename(take: Take) {
		if (editing !== take.id) return;
		editing = null;
		const name = draft.trim().slice(0, NAME_MAX);
		if (!name || name === take.name) return;
		const saved = await updateTake(take.id, () => ({ name })).catch(() => null);
		if (saved) replace(saved);
	}

	async function remove(take: Take) {
		const ok = await confirmDialog.confirm(
			`Remove ${take.name}?`,
			take.sent.length > 0
				? "It's deleted from this browser. The demo it was sent as stays with the band."
				: "It's deleted from this browser, and it hasn't been sent anywhere: this is the only copy.",
			{ confirmLabel: 'Remove' }
		);
		if (!ok) return;
		await deleteTake(take.id).catch(() => {});
		if (openId === take.id) openId = null;
		takes = takes.filter((each) => each.id !== take.id);
	}

	function handleSent(take: Take, band: { name: string }, _trackId: string, demoTitle?: string) {
		replace(take);
		toast.show(demoTitle ? `Added to ${demoTitle}'s riffs` : `Sent to ${band.name}`, {
			variant: 'success'
		});
	}

	const dateFormat = new Intl.DateTimeFormat(undefined, {
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});

	const muted = 'text-sm text-surface-600 dark:text-surface-300';
	const hint = 'text-xs text-surface-500 dark:text-surface-300';
	const link =
		'focus-live rounded-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-300';
</script>

<svelte:head>
	<title>Ideas · Setlist</title>
</svelte:head>

<div class="page-frame">
	{#if forBand}
		<a
			href={forDemo
				? `/bands/${forBand.id}/demos/${forDemo.id}`
				: `/bands/${forBand.id}/demos${folderId ? `?folder=${folderId}` : ''}`}
			class="focus-live mb-2 -ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-surface-500 hover:bg-surface-100 hover:text-surface-700 dark:text-surface-300 dark:hover:bg-surface-800 dark:hover:text-surface-100"
		>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="m15 18-6-6 6-6" />
			</svg>
			{forDemo ? `Back to ${forDemo.title}` : `Back to ${forBand.name}'s demos`}
		</a>
	{/if}
	<div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
		<div class="min-w-0">
			<h1 class="font-display text-3xl text-surface-900 dark:text-surface-100">Ideas</h1>
			<p class="mt-1 max-w-prose {muted}">
				Record a riff while it's fresh, then send it to a band's Demos. A take stays on this device
				until you send it. Time here logs as songwriting.
			</p>
		</div>
		{#if tracker}
			<PracticeClock {tracker} />
		{/if}
	</div>

	<div
		class="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start"
	>
		<section aria-label="Recorder" class="{panel} p-4 md:p-5">
			<RecorderPanel {owner} {canKeep} />
		</section>

		<section aria-labelledby="takes-heading" class="min-w-0">
			<h2 id="takes-heading" class={sectionHeading}>Takes</h2>
			{#if mounted && takes.length === 0 && !laneShown}
				<p class="mt-1 max-w-prose {muted}">
					Nothing recorded on this device yet. Hit Record and play it once through.
				</p>
			{:else if takes.length > 0 || laneShown}
				<ul class="{panel} {panelRows} mt-3">
					{#if laneShown}
						<!-- Where the take lands: newest first, so the top -->
						<li data-testid="recording-lane" class="px-4 pt-3 pb-4">
							<div class="flex min-h-8 items-center gap-2">
								<span
									class="h-2 w-2 shrink-0 rounded-full {recorder.recording
										? 'bg-neon-600 shadow-glow-neon dark:bg-neon-400'
										: 'bg-surface-400'}"
									aria-hidden="true"
								></span>
								<p
									class="min-w-0 flex-1 truncate font-medium text-surface-900 dark:text-surface-100"
								>
									{nextTakeName(takes.map((take) => take.name))}
									<span class="font-normal {hint}">
										· {recorder.recording
											? `Recording from the ${recorder.source === 'rig' ? 'rig' : 'mic'}`
											: 'Keeping…'}
									</span>
								</p>
								{#if recorder.phase !== 'idle'}
									<span
										class="shrink-0 font-display text-base font-bold text-accent-600 dark:text-accent-hot"
									>
										<Digits value={formatDuration(Math.floor(recorder.seconds))} />
									</span>
								{/if}
							</div>
							<div class="mt-2">
								<LiveWaveform />
							</div>
						</li>
					{/if}
					{#each takes as take (take.id)}
						{@const open = openId === take.id}
						<li data-testid="take">
							<div class="flex min-h-14 items-center gap-2 py-2 pr-2 pl-4">
								<div class="min-w-0 flex-1">
									{#if editing === take.id}
										<input
											type="text"
											class="{field} min-h-9"
											maxlength={NAME_MAX}
											aria-label="Name for {take.name}"
											bind:value={draft}
											use:focusAndSelect
											onblur={() => rename(take)}
											onkeydown={(e) => {
												if (e.key === 'Enter') void rename(take);
												if (e.key === 'Escape') editing = null;
											}}
										/>
									{:else}
										<p class="truncate font-medium text-surface-900 dark:text-surface-100">
											{take.name}
										</p>
										<p class="truncate {hint}">
											{dateFormat.format(take.createdAt)} ·
											{take.source === 'rig' ? `Rig, ${take.sourceLabel}` : take.sourceLabel}
											{#each take.sent as sent (sent.riffId ?? sent.trackId)}
												{#if sent.riffId}
													· Riff on
													<a
														href="/bands/{sent.bandId}/demos/{sent.trackId}?riff={sent.riffId}"
														class={link}>{sent.demoTitle ?? sent.bandName}</a
													>
												{:else}
													· Sent to
													<a href="/bands/{sent.bandId}/demos/{sent.trackId}" class={link}
														>{sent.bandName}</a
													>
												{/if}
											{/each}
										</p>
									{/if}
								</div>
								<span
									class="shrink-0 font-display text-base font-bold text-accent-600 dark:text-accent-hot"
									data-testid="take-length"
								>
									{formatDuration(Math.round(takeSeconds(take)))}
								</span>
								<button
									type="button"
									class={rowAction}
									aria-expanded={open}
									aria-label="{open ? 'Close' : 'Open'} {take.name}"
									onclick={() => (openId = open ? null : take.id)}
								>
									{open ? 'Close' : 'Open'}
								</button>
								<button
									type="button"
									class={iconButton}
									aria-label="Rename {take.name}"
									title="Rename"
									onclick={() => startRename(take)}
								>
									<svg
										width="16"
										height="16"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<path d="M12 20h9" />
										<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
									</svg>
								</button>
								<button
									type="button"
									class={iconButton}
									aria-label="Remove {take.name}"
									title="Remove"
									onclick={() => remove(take)}
								>
									<svg
										width="16"
										height="16"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<path d="M3 6h18" />
										<path d="M8 6V4h8v2" />
										<path d="M19 6l-1 14H6L5 6" />
									</svg>
								</button>
							</div>
							{#if open}
								<TakeEditor
									{take}
									bands={data.bands}
									demos={data.demos}
									supabase={data.supabase}
									{bandId}
									{folderId}
									demoId={forDemo?.id ?? null}
									onchange={replace}
									onsent={handleSent}
								/>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
</div>

<ConfirmDialog bind:this={confirmDialog} />
<Toast bind:this={toast} />
