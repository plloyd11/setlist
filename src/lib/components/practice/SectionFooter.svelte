<script lang="ts">
	import { panelFooter, quietButton, smallField } from './practiceStyles.js';
	import { sameRange, type SectionFit } from '#lib/utils/sections.js';
	import { MAX_SECTIONS, type LoopRange, type SavedSection } from '#lib/utils/practicePrefs.js';

	let {
		sections,
		loop,
		loopFit,
		disabled = false,
		onmark,
		onsaveloop
	}: {
		sections: SavedSection[];
		loop: LoopRange | null;
		/** How the loop would sit among the sections, if it were saved as one */
		loopFit: SectionFit;
		disabled?: boolean;
		onmark: () => void;
		/** `makeRoom`: its neighbours give way. Otherwise it lies over them. */
		onsaveloop: (label: string, makeRoom: boolean) => void;
	} = $props();

	let naming = $state(false);
	let newLabel = $state('');
	// Where a new section goes when others are in its way. Across an edge, it's most
	// likely one that was missed; well inside a section, a part of it. Either can be picked.
	let placed = $state<'room' | 'over' | null>(null);
	let placement = $derived(placed ?? (loopFit === 'beside' ? 'room' : 'over'));

	let full = $derived(sections.length >= MAX_SECTIONS);
	// A loop that already is a section has nothing left to save
	let loopIsSaved = $derived(loop !== null && sections.some((s) => sameRange(s, loop)));

	function commitNew() {
		const label = newLabel.trim();
		const makeRoom = loopFit !== 'clear' && placement === 'room';
		closeNew();
		if (label) onsaveloop(label, makeRoom);
	}

	function closeNew() {
		naming = false;
		newLabel = '';
		placed = null;
	}

	const keycap =
		'rounded border border-surface-300 bg-surface-100 px-1 text-label font-medium text-surface-600 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-300';
</script>

<div class="flex flex-wrap items-center gap-1 rounded-b-xl px-2.5 py-2 {panelFooter}">
	{#if naming}
		<!-- Leaving the field saves it, but going to the choice under it isn't leaving -->
		<div
			class="w-full space-y-2"
			onfocusout={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitNew();
			}}
		>
			<!-- svelte-ignore a11y_autofocus — revealed by an explicit click -->
			<input
				type="text"
				bind:value={newLabel}
				autofocus
				maxlength="40"
				placeholder="Name this loop"
				aria-label="New section name"
				onkeydown={(e) => {
					if (e.key === 'Enter') commitNew();
					if (e.key === 'Escape') closeNew();
				}}
				class={smallField}
			/>
			{#if loopFit !== 'clear'}
				<div class="flex items-center gap-2">
					<div role="group" aria-label="Where it goes" class="flex">
						{#each [{ value: 'room' as const, label: 'Make room' }, { value: 'over' as const, label: 'Lay over' }] as choice (choice.value)}
							<!-- The press mustn't take focus from the name: Safari gives a clicked
							     button none, so the field would look left, and save too soon -->
							<button
								type="button"
								aria-pressed={placement === choice.value}
								onmousedown={(e) => e.preventDefault()}
								onclick={() => (placed = choice.value)}
								class="focus-live relative -ml-px min-h-9 border px-2.5 text-sm font-medium first:ml-0 first:rounded-l-lg last:rounded-r-lg focus-visible:z-10 {placement ===
								choice.value
									? 'z-[1] border-accent-500 bg-accent-500 text-white'
									: 'border-surface-300 text-surface-700 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-700'}"
							>
								{choice.label}
							</button>
						{/each}
					</div>
					<button
						type="button"
						onmousedown={(e) => e.preventDefault()}
						onclick={commitNew}
						disabled={!newLabel.trim()}
						class="focus-live ml-auto min-h-9 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white shadow-sm hover:bg-accent-600 disabled:opacity-50"
					>
						Save
					</button>
				</div>
				<p class="text-xs text-surface-600 dark:text-surface-300">
					{placement === 'room'
						? 'Goes in between: the sections around it are trimmed to fit.'
						: 'Goes on top: the sections under it stay as they are.'}
				</p>
			{/if}
		</div>
	{:else}
		<button
			type="button"
			onclick={onmark}
			disabled={disabled || full}
			title="Start a new section where the song is now"
			class="{quietButton} flex items-center gap-1.5"
		>
			Mark here <kbd class={keycap} aria-hidden="true">S</kbd>
		</button>
		<button
			type="button"
			onclick={() => (naming = true)}
			disabled={disabled || !loop || loopIsSaved || full}
			title={loop ? undefined : 'Set a loop first: drag on the waveform, or press [ and ]'}
			class={quietButton}
		>
			Save loop
		</button>
	{/if}
</div>
