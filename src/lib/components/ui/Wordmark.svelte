<script lang="ts">
	import { ETLIST, PICK_S, WORDMARK_VIEWBOX } from './wordmark.js';

	/**
	 * The wordmark in one piece. It takes the text colour, and the pick can have a colour of
	 * its own. Size it by height; the width follows.
	 */
	let { class: className = '', pick }: { class?: string; pick?: string } = $props();
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox={WORDMARK_VIEWBOX}
	class={className}
	role="img"
	aria-label="Setlist"
>
	<path fill={pick ?? 'currentColor'} fill-rule="evenodd" d={PICK_S} />
	<path fill="currentColor" d={ETLIST} />
</svg>
