<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import RecordControl from '#lib/components/ideas/RecordControl.svelte';
	import TakeEditor from '#lib/components/ideas/TakeEditor.svelte';
	import {
		field,
		microLabel,
		panel,
		panelRows,
		sectionHeading
	} from '#lib/components/practice/practiceStyles.js';
	import RigMeter from '#lib/components/rig/RigMeter.svelte';
	import { focusAndSelect, iconButton, rowAction } from '#lib/components/rig/rigNames.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { deleteTake, listTakes, updateTake } from '#lib/utils/takeStore.js';
	import { MAX_TAKE_SECONDS, takeSeconds, type Take, type TakeSource } from '#lib/utils/takes.js';

	/**
	 * Ideas: record a riff while it's fresh, then send it to a band's Demos. A take is
	 * kept in this browser (takeStore.ts) until it's sent, so this page is the only
	 * place it exists. The recorder is the app's one (recorder.svelte.ts): from the rig
	 * when it's on, or from a plain microphone.
	 */
	let { data } = $props();

	const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	const MIC_KEY = 'ideas:mic:v1';
	const NAME_MAX = 80;
	const SOURCES: { value: TakeSource; label: string }[] = [
		{ value: 'rig', label: 'Rig' },
		{ value: 'mic', label: 'Mic' }
	];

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

	let mounted = $state(false);
	let source = $state<TakeSource>('mic');
	let micId = $state('');
	let takes = $state<Take[]>([]);
	/** False when this browser has nowhere to keep them (some private windows) */
	let canKeep = $state(true);
	let openId = $state<string | null>(null);
	let editing = $state<string | null>(null);
	let draft = $state('');

	let idle = $derived(recorder.phase === 'idle');
	let rigOff = $derived(source === 'rig' && !rig.monitoring);
	// From the rig, the level that can go wrong is the interface's input. A plain
	// mic has only the one.
	let level = $derived(source === 'rig' ? rig.peakDb : recorder.peakDb);

	async function load() {
		if (!owner) return;
		try {
			takes = await listTakes(owner);
			canKeep = true;
		} catch {
			canKeep = false;
		}
	}

	onMount(() => {
		// The rig carries on between screens: if it's on, that's what's being played
		source = rig.monitoring ? 'rig' : 'mic';
		micId = localStorage.getItem(MIC_KEY) ?? '';
		void recorder.loadMics();
		mounted = true;
	});

	// Every take kept, here or on the Rig page a moment ago, and the first read
	$effect(() => {
		void recorder.kept;
		void owner;
		untrack(() => {
			void load().then(() => {
				// Straight into the one just recorded, to hear it back
				if (recorder.last && takes.some((take) => take.id === recorder.last?.id)) {
					openId = recorder.last.id;
				}
			});
		});
	});

	// A remembered mic that's been unplugged falls back to the system's
	let micChoice = $derived(recorder.mics.some((mic) => mic.id === micId) ? micId : '');

	function chooseMic(id: string) {
		micId = id;
		if (id) localStorage.setItem(MIC_KEY, id);
		else localStorage.removeItem(MIC_KEY);
	}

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

	function handleSent(take: Take, band: { name: string }) {
		replace(take);
		toast.show(`Sent to ${band.name}`, { variant: 'success' });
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
			href="/bands/{forBand.id}/demos{folderId ? `?folder=${folderId}` : ''}"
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
			Back to {forBand.name}'s demos
		</a>
	{/if}
	<h1 class="font-display text-3xl text-surface-900 dark:text-surface-100">Ideas</h1>
	<p class="mt-1 max-w-prose {muted}">
		Record a riff while it's fresh, then send it to a band's Demos. A take stays on this device
		until you send it.
	</p>

	<div
		class="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start"
	>
		<section aria-label="Recorder" class="{panel} p-4 md:p-5">
			{#if !mounted}
				<!-- What can be recorded from is only known in the browser -->
				<div class="h-40"></div>
			{:else if !recorder.supported}
				<p class="font-display text-xl text-surface-900 dark:text-surface-100">
					This browser can't record
				</p>
				<p class="mt-1 {muted}">
					Recording needs a browser that can listen to a microphone. A current Chrome, Safari or
					Firefox will do.
				</p>
			{:else}
				<p class={microLabel} id="take-source-label">Record from</p>
				<div
					class="mt-1.5 grid grid-cols-2 gap-0.5 rounded-lg border border-surface-300 p-0.5 dark:border-surface-600"
					role="group"
					aria-labelledby="take-source-label"
				>
					{#each SOURCES as each (each.value)}
						<button
							type="button"
							aria-pressed={source === each.value}
							disabled={!idle}
							onclick={() => (source = each.value)}
							class="focus-live min-h-11 rounded-md text-sm font-medium transition-colors duration-150 {source ===
							each.value
								? 'bg-accent-500 text-white shadow-sm'
								: 'text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-700'}"
						>
							{each.label}
						</button>
					{/each}
				</div>

				<p class="mt-2.5 {muted}">
					{#if source === 'mic'}
						A microphone, as it is. Nothing is played back while you record.
					{:else if rig.monitoring}
						What the <a href="/rig" class={link}>rig</a> is playing: the amp and the cab are in the take.
					{:else}
						The rig is off.
						<a href="/rig" class={link}>Turn it on</a>, then come back.
					{/if}
				</p>

				{#if source === 'mic' && recorder.mics.length > 1}
					<label class="sr-only" for="take-mic">Microphone</label>
					<select
						id="take-mic"
						class="{field} mt-3"
						value={micChoice}
						disabled={!idle}
						onchange={(e) => chooseMic(e.currentTarget.value)}
					>
						<option value="">The system's microphone</option>
						{#each recorder.mics as mic (mic.id)}
							<option value={mic.id}>{mic.label}</option>
						{/each}
					</select>
				{/if}

				<div class="mt-4">
					<RecordControl
						{source}
						{owner}
						deviceId={source === 'mic' ? micChoice || null : null}
						disabled={rigOff || !canKeep || !owner}
					/>
				</div>

				<div class="mt-4" data-testid="take-meter">
					<RigMeter db={level} live={recorder.recording} lamp="Clip" lampOn={level > -1} />
				</div>

				<div aria-live="polite">
					{#if recorder.error}
						<p role="alert" class="mt-3 text-sm text-danger-700 dark:text-danger-300">
							{recorder.error}
						</p>
					{:else if !canKeep}
						<p role="alert" class="mt-3 text-sm text-danger-700 dark:text-danger-300">
							This browser won't let the app keep anything, so there's nowhere for a take to go. A
							private window does this.
						</p>
					{:else if recorder.note}
						<p class="mt-3 {muted}">{recorder.note}</p>
					{:else if recorder.recording}
						<p class="mt-3 {hint}">
							Recording. A take can run to {formatDuration(MAX_TAKE_SECONDS)}; leaving this page
							stops it and keeps it.
						</p>
					{/if}
				</div>
			{/if}
		</section>

		<section aria-labelledby="takes-heading" class="min-w-0">
			<h2 id="takes-heading" class={sectionHeading}>Takes</h2>
			{#if mounted && takes.length === 0}
				<p class="mt-1 max-w-prose {muted}">
					Nothing recorded on this device yet. Hit Record and play it once through.
				</p>
			{:else if takes.length > 0}
				<ul class="{panel} {panelRows} mt-3">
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
											{#each take.sent as sent (sent.trackId)}
												· Sent to
												<a href="/bands/{sent.bandId}/demos/{sent.trackId}" class={link}
													>{sent.bandName}</a
												>
											{/each}
										</p>
									{/if}
								</div>
								<span
									class="shrink-0 font-display text-base font-bold text-accent-600 dark:text-accent-hot"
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
									supabase={data.supabase}
									{bandId}
									{folderId}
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
