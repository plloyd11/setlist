<script lang="ts">
	import { onMount } from 'svelte';
	import RecordControl from '#lib/components/ideas/RecordControl.svelte';
	import { field, microLabel } from '#lib/components/practice/practiceStyles.js';
	import RigMeter from '#lib/components/rig/RigMeter.svelte';
	import { formatDuration } from '#lib/utils/duration.js';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { MAX_TAKE_SECONDS, type TakeSource } from '#lib/utils/takes.js';

	/**
	 * Where a take is started: what it's recorded from (the rig when it's on, or a
	 * microphone), the record switch, and the level going in. Ideas has it, and so
	 * does a demo's Add a riff. The recorder is the app's one, so this is only its
	 * controls; the take it keeps is in this browser (takeStore.ts) like any other.
	 */
	let {
		owner,
		canKeep = true
	}: {
		/** Whose take it will be */
		owner: string;
		/** False when this browser has nowhere to keep a take (some private windows) */
		canKeep?: boolean;
	} = $props();

	const uid = $props.id();
	const MIC_KEY = 'ideas:mic:v1';
	const SOURCES: { value: TakeSource; label: string }[] = [
		{ value: 'rig', label: 'Rig' },
		{ value: 'mic', label: 'Mic' }
	];

	let mounted = $state(false);
	let source = $state<TakeSource>('mic');
	let micId = $state('');

	let idle = $derived(recorder.phase === 'idle');
	let rigOff = $derived(source === 'rig' && !rig.monitoring);
	// From the rig, the level that can go wrong is the interface's input. A plain
	// mic has only the one.
	let level = $derived(source === 'rig' ? rig.peakDb : recorder.peakDb);

	onMount(() => {
		// The rig carries on between screens: if it's on, that's what's being played
		source = rig.monitoring ? 'rig' : 'mic';
		micId = localStorage.getItem(MIC_KEY) ?? '';
		void recorder.loadMics();
		mounted = true;
	});

	// A remembered mic that's been unplugged falls back to the system's
	let micChoice = $derived(recorder.mics.some((mic) => mic.id === micId) ? micId : '');

	function chooseMic(id: string) {
		micId = id;
		if (id) localStorage.setItem(MIC_KEY, id);
		else localStorage.removeItem(MIC_KEY);
	}

	const muted = 'text-sm text-surface-600 dark:text-surface-300';
	const hint = 'text-xs text-surface-500 dark:text-surface-300';
	const link =
		'focus-live rounded-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-300';
</script>

{#if !mounted}
	<!-- What can be recorded from is only known in the browser -->
	<div class="h-40"></div>
{:else if !recorder.supported}
	<p class="font-display text-xl text-surface-900 dark:text-surface-100">
		This browser can't record
	</p>
	<p class="mt-1 {muted}">
		Recording needs a browser that can listen to a microphone. A current Chrome, Safari or Firefox
		will do.
	</p>
{:else}
	<p class={microLabel} id="{uid}-source">Record from</p>
	<div
		class="mt-1.5 grid grid-cols-2 gap-0.5 rounded-lg border border-surface-300 p-0.5 dark:border-surface-600"
		role="group"
		aria-labelledby="{uid}-source"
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
		<label class="sr-only" for="{uid}-mic">Microphone</label>
		<select
			id="{uid}-mic"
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
				This browser won't let the app keep anything, so there's nowhere for a take to go. A private
				window does this.
			</p>
		{:else if recorder.note}
			<p class="mt-3 {muted}">{recorder.note}</p>
		{:else if recorder.recording}
			<p class="mt-3 {hint}">
				Recording. A take can run to {formatDuration(MAX_TAKE_SECONDS)}; leaving this page stops it
				and keeps it.
			</p>
		{/if}
	</div>
{/if}
