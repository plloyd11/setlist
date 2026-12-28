<script lang="ts">
	import SectionEditor from './SectionEditor.svelte';
	import SectionFooter from './SectionFooter.svelte';
	import SectionUndo from './SectionUndo.svelte';
	import { microLabel } from './practiceStyles.js';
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
		onnote,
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
		onnote: (id: string, note: string) => void;
		ondelete: (id: string) => void;
		onsettoloop: (id: string) => void;
		onjoin: (id: string) => void;
		onundo: () => void;
		onredo: () => void;
	} = $props();

	let editingId = $state<string | null>(null);
	let editor = $state<SectionEditor | undefined>();

	const range = (r: LoopRange) =>
		`${formatDuration(Math.round(r.start))}–${formatDuration(Math.round(r.end))}`;

	function startEdit(section: SavedSection) {
		// A name typed into another row isn't thrown away by opening this one
		editor?.commit();
		editingId = section.id;
	}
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
			<SectionUndo {undoable} {redoable} {onundo} {onredo} />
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
				<li>
					{#if editingId === section.id}
						<SectionEditor
							bind:this={editor}
							{section}
							{loop}
							after={sectionAfter(sections, section.id)}
							{disabled}
							{onrename}
							{onnote}
							{onsettoloop}
							{onjoin}
							{ondelete}
							onclose={() => (editingId = null)}
						/>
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
								<span class="min-w-0 flex-1">
									<span
										class="block truncate text-sm font-medium text-surface-900 dark:text-surface-100"
									>
										{section.label}
									</span>
									{#if section.note}
										<span class="block text-xs text-surface-600 dark:text-surface-300">
											{section.note}
										</span>
									{/if}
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

	<SectionFooter {sections} {loop} {loopFit} {disabled} {onmark} {onsaveloop} />
</section>
