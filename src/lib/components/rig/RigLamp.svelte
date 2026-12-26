<script lang="ts">
	import { onDestroy } from 'svelte';
	import { fabLabel } from './fab.js';

	/**
	 * A word that lights red when something's wrong at this point in the chain. It stays
	 * lit long enough to catch out of the corner of an eye.
	 */
	let { label, on, title }: { label: string; on: boolean; title?: string } = $props();

	const HOLD_MS = 2000;
	let lit = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		clearTimeout(timer);
		if (on) lit = true;
		else timer = setTimeout(() => (lit = false), HOLD_MS);
	});
	onDestroy(() => clearTimeout(timer));
</script>

<span
	class="{fabLabel} {lit
		? 'text-fab-red [text-shadow:0_0_8px_var(--color-fab-red)]'
		: 'text-fab-muted/70'}"
	data-lamp={lit ? 'on' : 'off'}
	{title}
	aria-hidden="true"
>
	{label}
</span>
