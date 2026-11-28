<script lang="ts">
	import { onDestroy } from 'svelte';
	import Digits from '#lib/components/ui/Digits.svelte';
	import { formatDuration } from '#lib/utils/duration.js';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import type { TakeSource } from '#lib/utils/takes.js';

	/**
	 * The record switch, wherever a take can be started: Ideas, and the foot of the
	 * rack on the Rig page. Built like the rig's Monitor switch, and lit the same way,
	 * only while it's live. The recorder is one for the app, so this is just its face.
	 */
	let {
		source,
		owner,
		deviceId = null,
		disabled = false
	}: {
		source: TakeSource;
		/** Whose take it will be */
		owner: string;
		/** Mic only: which input, or the system's default */
		deviceId?: string | null;
		disabled?: boolean;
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
