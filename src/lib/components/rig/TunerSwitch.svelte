<script lang="ts">
	import { onMount } from 'svelte';
	import { rig } from '#lib/utils/rig.svelte.js';

	/**
	 * The tuner's footswitch, on the Rig page and the practice panel alike. On, it mutes
	 * the headphones as a tuner pedal does, and turns the rig on if it was off. The lamp
	 * is copper like the pedal's: chartreuse is for the rig being live, and the in-tune lamp.
	 */
	let { disabled = false }: { disabled?: boolean } = $props();

	let on = $derived(rig.tunerOn);

	// Muted headphones with no tuner in sight would look like the rig had died. Leaving the
	// last screen with a switch turns it off. Checked a moment later: the rig panel swaps
	// one switch for another as it opens and closes, and that isn't leaving.
	onMount(() => {
		rig.tunerViews += 1;
		return () => {
			rig.tunerViews -= 1;
			setTimeout(() => {
				if (rig.tunerViews === 0 && rig.tunerOn) void rig.setTuner(false);
			}, 0);
		};
	});
</script>

<button
	type="button"
	aria-label="Tuner"
	aria-pressed={on}
	disabled={disabled || rig.busy}
	onclick={() => rig.setTuner(!on)}
	class="focus-live flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-surface-300 px-3 text-sm font-medium text-surface-800 transition-colors duration-150 hover:bg-surface-100 disabled:opacity-50 disabled:hover:bg-transparent dark:border-surface-600 dark:text-surface-100 dark:hover:bg-surface-700"
>
	<span
		class="h-2.5 w-2.5 rounded-full {on
			? 'bg-accent-500 shadow-glow-accent dark:bg-accent-hot'
			: 'bg-surface-400 dark:bg-surface-500'}"
		aria-hidden="true"
	></span>
	<span aria-hidden="true">Tuner</span>
</button>
