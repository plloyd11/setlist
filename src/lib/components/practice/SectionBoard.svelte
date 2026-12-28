<script lang="ts">
	import SectionEditor from './SectionEditor.svelte';
	import SectionFooter from './SectionFooter.svelte';
	import SectionUndo from './SectionUndo.svelte';
	import { microLabel, panel, panelRows } from './practiceStyles.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { sameRange, sectionAfter, type SectionFit } from '#lib/utils/sections.js';
	import { agoText, coveredSince, speedSteps, type SpeedStep } from '#lib/utils/sectionProgress.js';
	import {
		MAX_SECTIONS,
		SPEED_DETENTS,
		type CleanMark,
		type LoopRange,
		type SavedSection,
		type Stretch
	} from '#lib/utils/practicePrefs.js';

	// The section list with room to say more: how fast each section is clean, when it was
	// last worked on, and what to remember. It takes the list's place on a wide screen
	// with no chart up, so it does everything the list does.

	let {
		sections,
		clean,
		drilled,
		speed,
		loop,
		loopEnabled,
		loopFit,
		current,
		undoable,
		redoable,
		notice = '',
		disabled = false,
		onclean,
		onunclean,
		ondrill,
		onrecall,
		onmark,
		onsaveloop,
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
		clean: CleanMark[];
		drilled: Stretch[];
		speed: number;
		loop: LoopRange | null;
		loopEnabled: boolean;
		loopFit: SectionFit;
		/** The section under the playhead */
		current: SavedSection | null;
		undoable: string | null;
		redoable: string | null;
		/** Why the last thing asked for didn't happen */
		notice?: string;
		disabled?: boolean;
		/** Call the section being looped clean at the speed it's at */
		onclean: () => void;
		onunclean: () => void;
		/** Loop a section at a speed */
		ondrill: (section: SavedSection, speed: number) => void;
		onrecall: (section: SavedSection) => void;
		onmark: () => void;
		onsaveloop: (label: string, makeRoom: boolean) => void;
		onrename: (id: string, label: string) => void;
		onnote: (id: string, note: string) => void;
		ondelete: (id: string) => void;
		onsettoloop: (id: string) => void;
		onjoin: (id: string) => void;
		onundo: () => void;
		onredo: () => void;
	} = $props();

	let rows = $derived(
		sections.map((section) => ({
			section,
			steps: speedSteps(clean, section),
			lastAt: coveredSince(drilled, section)
		}))
	);
	let loopedRow = $derived.by(() => {
		const range = loop;
		return range ? (rows.find((row) => sameRange(row.section, range)) ?? null) : null;
	});
	// What Clean would mark. The loop has to be armed: playing on through the song, the
	// section just finished isn't the one the playhead is in.
	let drill = $derived(loopEnabled ? loopedRow : null);
	let shown = $derived(drill?.section ?? current);
	let cleanAt = $derived(drill?.steps.find((step) => step.speed === speed)?.cleanAt ?? null);

	let editing = $state<{ id: string; startOn: 'name' | 'note' } | null>(null);
	let editor = $state<SectionEditor | undefined>();

	function startEdit(section: SavedSection, startOn: 'name' | 'note') {
		// What's typed into another row isn't thrown away by opening this one
		editor?.commit();
		editing = { id: section.id, startOn };
	}

	const percent = (v: number) => `${Math.round(v * 100)}%`;
	const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
	const range = (r: LoopRange) =>
		`${formatDuration(Math.round(r.start))}–${formatDuration(Math.round(r.end))}`;

	const standing = (step: SpeedStep) =>
		step.cleanAt !== null
			? `, clean ${agoText(step.cleanAt)}`
			: step.passed
				? ', clean at a faster speed'
				: '';

	// Olive is a job done, as on a song marked Solid. Chartreuse is only the loop that's armed.
	function padTone(step: SpeedStep, looped: boolean): string {
		const fill =
			step.cleanAt !== null
				? 'border-success-500 bg-success-500 text-white dark:border-success-400 dark:bg-success-400 dark:text-surface-950'
				: step.passed
					? 'border-success-300 bg-success-100 text-success-700 dark:border-success-600 dark:bg-success-800 dark:text-success-200'
					: 'border-surface-300 bg-surface-100/60 text-surface-600 hover:border-accent-400 dark:border-surface-600 dark:bg-surface-900/40 dark:text-surface-300 dark:hover:border-accent-500';
		if (!looped) return fill;
		return `${fill} ring-2 ring-offset-2 ring-offset-surface-50 dark:ring-offset-surface-800 ${
			loopEnabled ? 'ring-neon-600 dark:ring-neon-400' : 'ring-surface-500 dark:ring-surface-300'
		}`;
	}
</script>

<section aria-label="Sections" class="board {panel}">
	{#if sections.length > 0}
		<!-- Read from where you're standing with a guitar on, so the note is large. The
		     height is held: the pads mustn't move as sections go by. -->
		<div class="now border-b border-surface-200 px-4 py-3 dark:border-surface-700">
			<div class="min-w-0">
				<p
					data-testid="board-section"
					class="truncate font-display text-xl leading-7 font-bold {shown
						? 'text-surface-900 dark:text-surface-100'
						: 'text-surface-500 dark:text-surface-300'}"
				>
					{shown?.label ?? 'Unmarked'}
				</p>
				<p class="min-h-5 text-sm text-surface-600 dark:text-surface-300">
					{#if drill}
						Looping at {percent(speed)}{#if cleanAt !== null}, clean {agoText(cleanAt)}
							<button
								type="button"
								onclick={onunclean}
								title="Marked by mistake: take the mark off"
								class="focus-live ml-1 rounded font-medium text-accent-600 underline underline-offset-2 hover:text-accent-700 dark:text-accent-400 dark:hover:text-accent-300"
							>
								Take it off
							</button>
						{/if}
					{:else}
						Pick a speed below to loop a section at it
					{/if}
				</p>
			</div>
			<div class="note-reading">
				<p
					data-testid="board-note"
					class="line-clamp-2 text-xl leading-7 font-medium text-surface-900 dark:text-surface-100"
				>
					{shown?.note ?? ''}
				</p>
			</div>
			<button
				type="button"
				onclick={onclean}
				disabled={disabled || !drill}
				title={drill
					? `That pass was clean: mark ${drill.section.label} at ${percent(speed)} (C)`
					: 'Loop a section first'}
				class="focus-live flex min-h-12 items-center justify-center gap-2 rounded-lg bg-accent-500 px-5 font-semibold text-white shadow-sm hover:bg-accent-600 disabled:opacity-50"
			>
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.5"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M20 6 9 17l-5-5" />
				</svg>
				Clean
				<kbd
					class="rounded border border-white/40 px-1 font-sans text-label font-medium"
					aria-hidden="true">C</kbd
				>
			</button>
		</div>
	{/if}

	<div class="row min-h-10 pt-1">
		<div class="name flex items-center gap-1">
			<h2 class="{microLabel} mr-2">Sections</h2>
			{#if sections.length > 0}
				<span class="range mr-1 text-xs whitespace-nowrap text-surface-500 dark:text-surface-300">
					{sections.length} of {MAX_SECTIONS}
				</span>
			{/if}
			<!-- Still here with the board empty: deleting the last one can be undone too -->
			{#if sections.length > 0 || undoable || redoable}
				<SectionUndo {undoable} {redoable} {onundo} {onredo} />
			{/if}
		</div>
		{#if sections.length > 0}
			<div class="pads wide-only" aria-hidden="true">
				{#each SPEED_DETENTS as detent (detent)}
					<span class="{microLabel} text-center">{percent(detent)}</span>
				{/each}
			</div>
			<span class="last wide-only {microLabel}" aria-hidden="true">Last looped</span>
			<span class="note wide-only {microLabel}" aria-hidden="true">Note</span>
		{/if}
	</div>

	{#if sections.length === 0}
		<p class="max-w-prose px-4 pb-4 text-sm text-surface-600 dark:text-surface-300">
			Mark each change as the song plays and it's mapped. Then each section gets a row here: loop it
			at any speed, mark the speeds you've got clean, and keep a note to see while it plays.
		</p>
	{:else}
		<ol class="border-t border-surface-200 dark:border-surface-700 {panelRows}">
			{#each rows as { section, steps, lastAt }, i (section.id)}
				{@const looped = loopedRow?.section.id === section.id}
				{@const armed = looped && loopEnabled}
				<li>
					{#if editing?.id === section.id}
						<SectionEditor
							bind:this={editor}
							{section}
							{loop}
							after={sectionAfter(sections, section.id)}
							startOn={editing.startOn}
							{disabled}
							{onrename}
							{onnote}
							{onsettoloop}
							{onjoin}
							{ondelete}
							onclose={() => (editing = null)}
						/>
					{:else}
						<div
							class="row group {looped
								? 'bg-accent-100/70 dark:bg-accent-900/30'
								: 'hover:bg-surface-100 dark:hover:bg-surface-700/40'}"
						>
							<button
								type="button"
								onclick={() => onrecall(section)}
								{disabled}
								aria-pressed={armed}
								aria-label="Loop {section.label}"
								title="Loop it at the speed you're at"
								class="name focus-inset flex min-h-10 min-w-0 items-center gap-2.5 rounded text-left disabled:opacity-50"
							>
								<!-- The number is its key: 1 to 9 loop a section from the keyboard -->
								<span
									class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-medium {armed
										? 'bg-neon-600 text-white shadow-glow-neon dark:bg-neon-400 dark:text-surface-950'
										: current?.id === section.id
											? 'bg-accent-500 text-white'
											: 'bg-surface-200 text-surface-700 dark:bg-surface-700 dark:text-surface-200'}"
								>
									{i + 1}
								</span>
								<span
									class="min-w-0 truncate text-sm font-medium text-surface-900 dark:text-surface-100"
								>
									{section.label}
								</span>
								<span class="range ml-auto shrink-0 text-xs text-surface-500 dark:text-surface-300">
									{range(section)}
								</span>
							</button>

							<!-- Out of the tab order, or every row would be seven stops: from the keyboard,
							     loop the section and turn Speed -->
							<div class="pads" role="group" aria-label="{section.label} by speed">
								{#each steps as step (step.speed)}
									{@const here = looped && step.speed === speed}
									<button
										type="button"
										tabindex="-1"
										{disabled}
										aria-pressed={here && loopEnabled}
										aria-label="{section.label} at {percent(step.speed)}{standing(step)}"
										title="{percent(step.speed)}{standing(step)}"
										onclick={() => ondrill(section, step.speed)}
										class="flex h-7 items-center justify-center rounded-md border transition-colors duration-150 disabled:opacity-50 motion-reduce:transition-none {padTone(
											step,
											here
										)}"
									>
										<span class="narrow-only text-xs font-medium"
											>{Math.round(step.speed * 100)}</span
										>
										{#if step.cleanAt !== null}
											<svg
												class="wide-only"
												width="14"
												height="14"
												viewBox="0 0 24 24"
												fill="none"
												stroke="currentColor"
												stroke-width="3"
												stroke-linecap="round"
												stroke-linejoin="round"
												aria-hidden="true"
											>
												<path d="M20 6 9 17l-5-5" />
											</svg>
										{/if}
									</button>
								{/each}
							</div>

							<span
								class="last text-sm {lastAt === null
									? 'text-surface-500 dark:text-surface-300'
									: 'text-surface-700 dark:text-surface-200'}"
							>
								<span class="sr-only">Last looped:</span>
								{lastAt === null ? 'Never' : capital(agoText(lastAt))}
							</span>

							<!-- The pencil opens the same fields, so this isn't a tab stop of its own -->
							<button
								type="button"
								tabindex="-1"
								title={section.note}
								onclick={() => startEdit(section, 'note')}
								class="note min-h-8 min-w-0 truncate rounded text-left text-sm {section.note
									? 'text-surface-700 hover:text-surface-900 dark:text-surface-200 dark:hover:text-surface-50'
									: 'wide-only text-surface-500 opacity-0 group-hover:opacity-100 hover:text-surface-800 dark:text-surface-300 dark:hover:text-surface-100 pointer-coarse:opacity-100'}"
							>
								{section.note || 'Add a note'}
							</button>

							<button
								type="button"
								onclick={() => startEdit(section, 'name')}
								aria-label="Edit {section.label}"
								class="edit focus-live flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-surface-500 hover:bg-surface-200 hover:text-surface-800 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100"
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

	{#if notice}
		<p role="status" class="px-4 py-2 text-sm text-surface-600 dark:text-surface-300">{notice}</p>
	{/if}
	<SectionFooter {sections} {loop} {loopFit} {disabled} {onmark} {onsaveloop} />
</section>

<style>
	/* It answers to its own width, not the window's: the column beside it is fixed.
	   Short of room, a row is its name over its pads, and the pads carry the speeds. */
	.board {
		container-type: inline-size;
	}
	.now {
		display: grid;
		gap: 0.5rem 1.5rem;
	}
	.note-reading {
		display: flex;
		align-items: center;
		min-height: 1.75rem;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		grid-template-areas:
			'name last edit'
			'pads pads pads'
			'note note note';
		align-items: center;
		column-gap: 0.75rem;
		padding: 0.25rem 0.5rem 0.25rem 1rem;
	}
	.name {
		grid-area: name;
	}
	.pads {
		grid-area: pads;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		align-items: center;
		gap: 0.375rem;
		padding: 0.25rem 0.5rem 0.25rem 0;
	}
	.last {
		grid-area: last;
	}
	.note {
		grid-area: note;
	}
	.edit {
		grid-area: edit;
	}
	.wide-only {
		display: none;
	}

	@container (min-width: 40rem) {
		.now {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto;
			align-items: center;
		}
		.note-reading {
			min-height: 3.5rem;
		}
	}
	@container (min-width: 50rem) {
		.row {
			grid-template-columns: minmax(9rem, 1fr) 19rem 6rem minmax(0, 1.4fr) 2.25rem;
			grid-template-areas: 'name pads last note edit';
			padding-block: 0;
		}
		.pads {
			padding: 0;
		}
		.wide-only {
			display: block;
		}
		.pads.wide-only {
			display: grid;
		}
		.narrow-only {
			display: none;
		}
	}
	@container (min-width: 50rem) and (max-width: 66rem) {
		.range {
			display: none;
		}
	}
</style>
