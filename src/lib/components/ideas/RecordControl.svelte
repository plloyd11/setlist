<script lang="ts">
	import { onDestroy } from 'svelte';
	import Digits from '#lib/components/ui/Digits.svelte';
	import { fabPill, fabPillIdle } from '#lib/components/rig/fab.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import LiveWaveform from './LiveWaveform.svelte';
	import type { TakeSource } from '#lib/utils/takes.js';

	/**
	 * The record switch, wherever a take can be started: Ideas, and the bar
	 * across the Rig page. Built like the rig's Monitor switch, and lit the same way,
	 * only while it's live. The recorder is one for the app, so this is just its face.
	 */
	let {
		source,
		owner,
		deviceId = null,
		disabled = false,
		pill = false
	}: {
		source: TakeSource;
		/** Whose take it will be */
		owner: string;
		/** Mic only: which input, or the system's default */
		deviceId?: string | null;
		disabled?: boolean;
		/** As it looks in the bar across the Rig page's window */
		pill?: boolean;
	} = $props();

	let recording = $derived(recorder.recording);
	let busy = $derived(recorder.phase === 'starting' || recorder.phase === 'keeping');

	function toggle() {
		if (recording) void recorder.stop();
		else void recorder.start(source, owner, deviceId);
	}

	// Leaving the page ends the take, and keeps it
	onDestroy(() => {
		void recorder.stop();
	});
</script>

<!-- A closed tab would lose the take: it's only kept once it's stopped -->
<svelte:window
	onbeforeunload={(e) => {
		if (recorder.phase !== 'idle') e.preventDefault();
	}}
/>

{#if pill}
	<button
		type="button"
		onclick={toggle}
		aria-label={recording ? 'Stop recording' : 'Record'}
		title={recording
			? 'Stop, and keep the take in Ideas'
			: 'Records what you hear, amp and cab included, and keeps it in Ideas'}
		disabled={busy || (disabled && !recording)}
		data-recording={recording}
		class="{fabPill} {recording ? 'border-fab-red/70 bg-fab-red/16 text-fab-text' : fabPillIdle}"
	>
		<span
			class="h-2.5 w-2.5 shrink-0 bg-fab-red {recording
				? 'rounded-xs shadow-[0_0_8px_var(--color-fab-red)]'
				: 'rounded-full'}"
			aria-hidden="true"
		></span>
		{#if recording}
			<span data-testid="take-clock">
				<Digits value={formatDuration(Math.floor(recorder.seconds))} />
			</span>
			<span class="w-16" aria-hidden="true"><LiveWaveform height={16} /></span>
		{:else}
			<span aria-hidden="true">{recorder.phase === 'keeping' ? 'Keeping…' : 'Record'}</span>
		{/if}
	</button>
{:else}
	<button
		type="button"
		onclick={toggle}
		aria-label={recording ? 'Stop recording' : 'Record'}
		disabled={busy || (disabled && !recording)}
		data-recording={recording}
		class="focus-live flex min-h-14 w-full items-center gap-3 rounded-lg border px-5 transition-colors duration-150 disabled:opacity-50 sm:w-56 {recording
			? 'border-neon-600 text-surface-900 dark:border-neon-400 dark:text-surface-100'
			: 'border-accent-300 bg-accent-100 text-accent-800 hover:bg-accent-200 dark:border-accent-600 dark:bg-accent-800/50 dark:text-accent-200 dark:hover:bg-accent-800'}"
	>
		<span
			class="h-2.5 w-2.5 shrink-0 rounded-full {recording
				? 'bg-neon-600 shadow-glow-neon dark:bg-neon-400'
				: 'bg-current'}"
			aria-hidden="true"
		></span>
		<span class="font-display text-lg font-bold" aria-hidden="true">
			{recording ? 'Stop' : recorder.phase === 'keeping' ? 'Keeping…' : 'Record'}
		</span>
		<span class="ml-auto text-sm font-medium" data-testid="take-clock">
			<Digits value={formatDuration(Math.floor(recorder.seconds))} />
		</span>
	</button>
{/if}
