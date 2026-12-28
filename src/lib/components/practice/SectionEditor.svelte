<script lang="ts">
	import { untrack } from 'svelte';
	import { quietButton, smallField } from './practiceStyles.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { sameRange } from '#lib/utils/sections.js';
	import { MAX_NOTE_LENGTH, type LoopRange, type SavedSection } from '#lib/utils/practicePrefs.js';

	let {
		section,
		loop,
		after,
		startOn = 'name',
		disabled = false,
		onrename,
		onnote,
		onsettoloop,
		onjoin,
		ondelete,
		onclose
	}: {
		section: SavedSection;
		loop: LoopRange | null;
		/** The section it runs into, which it could be joined with */
		after: SavedSection | null;
		/** The field that has the cursor to begin with */
		startOn?: 'name' | 'note';
		disabled?: boolean;
		onrename: (id: string, label: string) => void;
		onnote: (id: string, note: string) => void;
		onsettoloop: (id: string) => void;
		onjoin: (id: string) => void;
		ondelete: (id: string) => void;
		onclose: () => void;
	} = $props();

	// What the fields opened with. An unnamed section's number can change while it's open.
	const opened = untrack(() => ({ label: section.label, note: section.note ?? '' }));
	let label = $state(opened.label);
	let note = $state(opened.note);

	let looped = $derived(loop !== null && sameRange(section, loop));

	/** Keep what's been typed, for a list that's about to open another row */
	export function commit() {
		const name = label.trim();
		if (name && name !== opened.label) onrename(section.id, name);
		if (note.trim() !== opened.note) onnote(section.id, note.trim());
	}

	function done() {
		commit();
		onclose();
	}

	function keys(e: KeyboardEvent) {
		if (e.key === 'Enter') done();
		if (e.key === 'Escape') onclose();
	}
</script>

<div class="space-y-2 bg-surface-100/60 px-4 py-2.5 dark:bg-surface-900/40">
	<div class="flex flex-wrap gap-2">
		<!-- svelte-ignore a11y_autofocus (revealed by an explicit click) -->
		<input
			type="text"
			bind:value={label}
			autofocus={startOn === 'name'}
			maxlength="40"
			aria-label="Section name"
			onkeydown={keys}
			class="{smallField} flex-[1_1_12rem]"
		/>
		<!-- svelte-ignore a11y_autofocus (revealed by an explicit click) -->
		<input
			type="text"
			bind:value={note}
			autofocus={startOn === 'note'}
			maxlength={MAX_NOTE_LENGTH}
			placeholder="A note to see while it plays"
			aria-label="Section note"
			onkeydown={keys}
			class="{smallField} flex-[2_1_12rem]"
		/>
	</div>
	<div class="flex flex-wrap items-center gap-1">
		<button
			type="button"
			onclick={() => onsettoloop(section.id)}
			disabled={disabled || !loop || looped}
			title={loop
				? 'Move this section to where the loop is now'
				: 'Set a loop first: drag on the waveform, or press [ and ]'}
			class={quietButton}
		>
			Set to loop{loop && !looped
				? ` ${formatDuration(Math.round(loop.start))}–${formatDuration(Math.round(loop.end))}`
				: ''}
		</button>
		{#if after}
			<button
				type="button"
				onclick={() => {
					done();
					onjoin(section.id);
				}}
				title="Make one section of this and {after.label}"
				class={quietButton}
			>
				Join with next
			</button>
		{/if}
		<button
			type="button"
			onclick={() => {
				onclose();
				ondelete(section.id);
			}}
			class="{quietButton} text-danger-700 hover:text-danger-800 dark:text-danger-300 dark:hover:text-danger-200"
		>
			Delete
		</button>
		<button
			type="button"
			onclick={done}
			class="focus-live ml-auto min-h-9 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
		>
			Done
		</button>
	</div>
</div>
