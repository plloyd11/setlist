<script lang="ts">
	import { rig } from '#lib/utils/rig.svelte.js';

	/**
	 * The pedal's footswitch, on the Rig page and the practice panel alike. Switched off,
	 * the capture stays loaded, so stepping back on is instant. The lamp is copper, like
	 * a pedal's own LED: chartreuse stays for the rig being live at all.
	 */
	let { disabled = false }: { disabled?: boolean } = $props();

	let on = $derived(rig.settings.pedalOn);
</script>

<button
	type="button"
	aria-label="Pedal on"
	aria-pressed={on}
	{disabled}
	onclick={() => rig.setPedalOn(!on)}
	class="focus-live flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-surface-300 px-3 text-sm font-medium text-surface-800 transition-colors duration-150 hover:bg-surface-100 disabled:opacity-50 disabled:hover:bg-transparent dark:border-surface-600 dark:text-surface-100 dark:hover:bg-surface-700"
>
	<span
		class="h-2.5 w-2.5 rounded-full {on && !disabled
			? 'bg-accent-500 shadow-glow-accent dark:bg-accent-hot'
			: 'bg-surface-400 dark:bg-surface-500'}"
		aria-hidden="true"
	></span>
	<span aria-hidden="true" class="w-6 text-left">{on ? 'On' : 'Off'}</span>
</button>
