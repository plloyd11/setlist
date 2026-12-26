<script lang="ts">
	import { fabLabel } from './fab.js';

	/** A small sliding switch with its name beside it */
	let {
		label,
		name = label,
		on,
		tint = 'var(--color-fab-teal)',
		title,
		ontoggle
	}: {
		label: string;
		/** For screen readers, where the same word is on two switches */
		name?: string;
		on: boolean;
		tint?: string;
		title?: string;
		ontoggle: () => void;
	} = $props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={on}
	aria-label={name}
	{title}
	onclick={ontoggle}
	class="focus-live flex shrink-0 items-center gap-1.5 rounded-sm"
>
	<span class="{fabLabel} {on ? 'text-fab-text' : 'text-fab-soft'}" aria-hidden="true">{label}</span
	>
	<span
		class="relative h-3.5 w-6.5 rounded-full bg-white/15 transition-colors duration-150"
		style:background-color={on ? tint : undefined}
		aria-hidden="true"
	>
		<span
			class="absolute top-0.5 left-0.5 h-2.5 w-2.5 rounded-full transition-transform duration-150 motion-reduce:transition-none {on
				? 'translate-x-3 bg-fab-void'
				: 'bg-fab-soft'}"
		></span>
	</span>
</button>
