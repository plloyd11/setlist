<script lang="ts">
	import { browser } from '$app/env';
	import { microLabel, panelFooter } from './practiceStyles.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { sameRange, sectionAfter, type SectionFit } from '#lib/utils/sections.js';
	import { MAX_SECTIONS, type LoopRange, type SavedSection } from '#lib/utils/practicePrefs.js';

	let {
		sections,
		loop,
		loopEnabled,
		loopFit,
		undoable,
		redoable,
		currentId,
		disabled = false,
		onmark,
		onsaveloop,
		onrecall,
		onrename,
		ondelete,
		onsettoloop,
		onjoin,
		onundo,
		onredo
	}: {
		/** In time order */
		sections: SavedSection[];
		loop: LoopRange | null;
		loopEnabled: boolean;
		/** How the loop would sit among the sections, if it were saved as one */
		loopFit: SectionFit;
		/** What Undo and Redo would do, or null for nothing */
		undoable: string | null;
		redoable: string | null;
		/** The section under the playhead */
		currentId: string | null;
		disabled?: boolean;
		onmark: () => void;
		/** `makeRoom`: its neighbours give way. Otherwise it lies over them. */
		onsaveloop: (label: string, makeRoom: boolean) => void;
		onrecall: (section: SavedSection) => void;
		onrename: (id: string, label: string) => void;
		ondelete: (id: string) => void;
		onsettoloop: (id: string) => void;
		onjoin: (id: string) => void;
		onundo: () => void;
		onredo: () => void;
	} = $props();

	let editingId = $state<string | null>(null);
	let editLabel = $state('');
	// What the field opened with. An unnamed section's number can change while it's open.
	let openedLabel = '';
	let naming = $state(false);
	let newLabel = $state('');
	// Where a new section goes when others are in its way. Across an edge, it's most
	// likely one that was missed; well inside a section, a part of it. Either can be picked.
	let placed = $state<'room' | 'over' | null>(null);
	let placement = $derived(placed ?? (loopFit === 'beside' ? 'room' : 'over'));

	let full = $derived(sections.length >= MAX_SECTIONS);
	// A loop that already is a section has nothing left to save
	let loopIsSaved = $derived(loop !== null && sections.some((s) => sameRange(s, loop)));

	const range = (r: LoopRange) =>
		`${formatDuration(Math.round(r.start))}–${formatDuration(Math.round(r.end))}`;

	function startEdit(section: SavedSection) {
		// A name typed into another row isn't thrown away by opening this one
		if (editingId) commitEdit();
		editingId = section.id;
		editLabel = openedLabel = section.label;
	}

	function commitEdit() {
		const label = editLabel.trim();
		const section = sections.find((s) => s.id === editingId);
		if (section && label && label !== openedLabel) onrename(section.id, label);
		editingId = null;
	}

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

	const mac = browser && /Mac|iP/.test(navigator.platform);
	const undoKeys = mac ? '⌘Z' : 'Ctrl+Z';
	const redoKeys = mac ? '⇧⌘Z' : 'Ctrl+Shift+Z';

	const quietButton =
		'focus-live min-h-9 rounded-lg px-2.5 text-sm font-medium text-surface-600 hover:bg-surface-100 hover:text-surface-800 disabled:opacity-50 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100';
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
	const field =
		'focus-live w-full rounded-lg border border-surface-300 bg-surface-50 px-3 py-1.5 text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-100';
	const keycap =
		'rounded border border-surface-300 bg-surface-100 px-1 text-label font-medium text-surface-600 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-300';
</script>

<section aria-label="Sections">
	<div class="flex min-h-7 items-center gap-1 pt-2 pr-2.5 pl-4">
		<h2 class="{microLabel} mr-auto">Sections</h2>
		{#if sections.length > 0}
			<span class="mr-1 text-xs text-surface-500 dark:text-surface-300">
				{sections.length} of {MAX_SECTIONS}
			</span>
		{/if}
		<!-- Still here with the list empty: deleting the last one can be undone too -->
		{#if sections.length > 0 || undoable || redoable}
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
		{/if}
	</div>

	{#if sections.length === 0}
		<p class="px-4 pt-1.5 pb-3 text-sm text-surface-600 dark:text-surface-300">
			Mark each change as the song plays and it's mapped: tap a section to loop it, or step through
			them from the transport.
		</p>
	{:else}
		<ol class="mt-1.5 pb-1">
			{#each sections as section, i (section.id)}
				{@const looped = loop !== null && sameRange(section, loop)}
				{@const armed = looped && loopEnabled}
				{@const after = editingId === section.id ? sectionAfter(sections, section.id) : null}
				<li>
					{#if editingId === section.id}
						<div class="space-y-2 bg-surface-100/60 px-4 py-2.5 dark:bg-surface-900/40">
							<!-- svelte-ignore a11y_autofocus — revealed by an explicit click -->
							<input
								type="text"
								bind:value={editLabel}
								autofocus
								maxlength="40"
								aria-label="Section name"
								onkeydown={(e) => {
									if (e.key === 'Enter') commitEdit();
									if (e.key === 'Escape') editingId = null;
								}}
								class={field}
							/>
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
									Set to loop{loop && !looped ? ` ${range(loop)}` : ''}
								</button>
								{#if after}
									<button
										type="button"
										onclick={() => {
											commitEdit();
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
										editingId = null;
										ondelete(section.id);
									}}
									class="{quietButton} text-danger-700 hover:text-danger-800 dark:text-danger-300 dark:hover:text-danger-200"
								>
									Delete
								</button>
								<button
									type="button"
									onclick={commitEdit}
									class="focus-live ml-auto min-h-9 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
								>
									Done
								</button>
							</div>
						</div>
					{:else}
						<div
							class="flex items-center {looped
								? 'bg-accent-100/70 dark:bg-accent-900/30'
								: 'hover:bg-surface-100 dark:hover:bg-surface-700/50'}"
						>
							<button
								type="button"
								onclick={() => onrecall(section)}
								{disabled}
								aria-pressed={armed}
								aria-label="Loop {section.label}"
								class="focus-inset flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1.5 pr-1 pl-4 text-left disabled:opacity-50"
							>
								<!-- The number is its key: 1 to 9 loop a section from the keyboard -->
								<span
									class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-medium {armed
										? 'bg-neon-600 text-white shadow-glow-neon dark:bg-neon-400 dark:text-surface-950'
										: currentId === section.id
											? 'bg-accent-500 text-white'
											: 'bg-surface-200 text-surface-700 dark:bg-surface-700 dark:text-surface-200'}"
								>
									{i + 1}
								</span>
								<span
									class="min-w-0 flex-1 truncate text-sm font-medium text-surface-900 dark:text-surface-100"
								>
									{section.label}
								</span>
								<span class="shrink-0 text-xs text-surface-500 dark:text-surface-300">
									{range(section)}
								</span>
							</button>
							<button
								type="button"
								onclick={() => startEdit(section)}
								aria-label="Edit {section.label}"
								class="focus-live mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-surface-500 hover:bg-surface-200 hover:text-surface-800 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100"
							>
								<svg
									width="15"
									height="15"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M12 20h9" />
									<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
								</svg>
							</button>
						</div>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}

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
					class={field}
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
</section>
