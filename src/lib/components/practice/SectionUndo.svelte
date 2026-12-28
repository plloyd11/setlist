<script lang="ts">
	import { browser } from '$app/env';

	let {
		undoable,
		redoable,
		onundo,
		onredo
	}: {
		/** What Undo and Redo would do to the sections, or null for nothing */
		undoable: string | null;
		redoable: string | null;
		onundo: () => void;
		onredo: () => void;
	} = $props();

	const mac = browser && /Mac|iP/.test(navigator.platform);
	const undoKeys = mac ? '⌘Z' : 'Ctrl+Z';
	const redoKeys = mac ? '⇧⌘Z' : 'Ctrl+Shift+Z';

	const historyButton =
		'focus-live flex h-7 w-7 items-center justify-center rounded-md text-surface-600 hover:bg-surface-100 hover:text-surface-800 disabled:opacity-35 disabled:hover:bg-transparent dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100';
	const icon = {
		width: 16,
		height: 16,
		viewBox: '0 0 24 24',
		fill: 'none',
		stroke: 'currentColor',
		'stroke-width': 2,
		'stroke-linecap': 'round',
		'stroke-linejoin': 'round',
		'aria-hidden': true
	} as const;
</script>

<button
	type="button"
	onclick={onundo}
	disabled={!undoable}
	aria-label={undoable ? `Undo ${undoable}` : 'Undo'}
	title={undoable ? `Undo ${undoable} (${undoKeys})` : `Nothing to undo (${undoKeys})`}
	class={historyButton}
>
	<svg {...icon}>
		<path d="M9 14 4 9l5-5" />
		<path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
	</svg>
</button>
<button
	type="button"
	onclick={onredo}
	disabled={!redoable}
	aria-label={redoable ? `Redo ${redoable}` : 'Redo'}
	title={redoable ? `Redo ${redoable} (${redoKeys})` : `Nothing to redo (${redoKeys})`}
	class={historyButton}
>
	<svg {...icon}>
		<path d="m15 14 5-5-5-5" />
		<path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
	</svg>
</button>
