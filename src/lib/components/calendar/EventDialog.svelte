<script lang="ts">
	import type { BandEventKind } from '#lib/types/database.js';
	import { field, fieldLabel, primaryButton } from '#lib/components/practice/practiceStyles.js';
	import { EVENT_KINDS, KIND_NAMES, timeInputValue } from '#lib/utils/calendar.js';
	import type { CalendarEvent, SetlistChoice } from './shared.js';

	let {
		setlists,
		onsave
	}: {
		setlists: SetlistChoice[];
		/** Returns what went wrong, so the dialog stays open to put it right, or null */
		onsave: (fields: Record<string, string>) => Promise<string | null>;
	} = $props();

	const uid = $props.id();

	let dialogEl = $state<HTMLDialogElement>();
	let editing = $state<string | null>(null);
	let kind = $state<BandEventKind>('practice');
	let startsOn = $state('');
	let startTime = $state('');
	let endTime = $state('');
	let title = $state('');
	let location = $state('');
	let notes = $state('');
	let setlistId = $state('');
	let error = $state('');
	let busy = $state(false);

	export function open(o: {
		event?: CalendarEvent;
		date?: string;
		kind?: BandEventKind;
		setlistId?: string;
		location?: string | null;
	}) {
		const event = o.event;
		editing = event?.id ?? null;
		kind = event?.kind ?? o.kind ?? 'practice';
		startsOn = event?.starts_on ?? o.date ?? '';
		startTime = timeInputValue(event?.start_time);
		endTime = timeInputValue(event?.end_time);
		title = event?.title ?? '';
		location = event?.location ?? o.location ?? '';
		notes = event?.notes ?? '';
		setlistId = event?.setlist_id ?? o.setlistId ?? '';
		error = '';
		busy = false;
		dialogEl?.showModal();
	}

	// Sets free to go on this gig: any not on a gig yet, and the one it has
	let choices = $derived(setlists.filter((s) => !s.attachedTo || s.attachedTo === editing));

	function pickSetlist(id: string) {
		setlistId = id;
		const set = setlists.find((s) => s.id === id);
		if (set?.venue && !location.trim()) location = set.venue;
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (busy || !startsOn) return;
		busy = true;
		const err = await onsave({
			id: editing ?? '',
			kind,
			starts_on: startsOn,
			start_time: startTime,
			end_time: startTime ? endTime : '',
			title,
			location,
			notes,
			setlist_id: kind === 'gig' ? setlistId : ''
		});
		busy = false;
		if (err) {
			error = err;
			return;
		}
		dialogEl?.close();
	}
</script>

<dialog
	bind:this={dialogEl}
	aria-labelledby="{uid}-title"
	class="m-auto w-full max-w-lg rounded-xl border border-surface-200 bg-surface-50 p-0 shadow-xl backdrop:bg-black/50 dark:border-surface-700 dark:bg-surface-800"
>
	<form class="flex flex-col gap-4 p-6" onsubmit={handleSubmit}>
		<h3
			id="{uid}-title"
			class="font-display text-lg font-semibold text-surface-900 dark:text-surface-100"
		>
			{editing ? 'Edit' : 'Add to the calendar'}
		</h3>

		<div role="group" aria-label="What is it?" class="flex">
			{#each EVENT_KINDS as option (option)}
				<button
					type="button"
					aria-pressed={kind === option}
					onclick={() => (kind = option)}
					class="focus-live relative -ml-px min-h-11 flex-1 border px-2 text-sm font-medium transition-colors duration-150 first:ml-0 first:rounded-l-lg last:rounded-r-lg focus-visible:z-10 {kind ===
					option
						? 'z-[1] border-accent-500 bg-accent-500 text-white'
						: 'border-surface-300 text-surface-700 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-700'}"
				>
					{KIND_NAMES[option]}
				</button>
			{/each}
		</div>

		<div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto]">
			<label class="block">
				<span class={fieldLabel}>Date</span>
				<input type="date" required bind:value={startsOn} class="{field} mt-1" />
			</label>
			<label class="block">
				<span class={fieldLabel}>Starts</span>
				<input type="time" bind:value={startTime} class="{field} mt-1 sm:w-32" />
			</label>
			<label class="block">
				<span class={fieldLabel}>Ends</span>
				<input
					type="time"
					bind:value={endTime}
					disabled={!startTime}
					class="{field} mt-1 disabled:opacity-50 sm:w-32"
				/>
			</label>
		</div>

		<label class="block">
			<span class={fieldLabel}>
				{kind === 'gig' ? 'Venue' : 'Where'} <span class="font-normal">(optional)</span>
			</span>
			<input
				type="text"
				bind:value={location}
				maxlength="200"
				placeholder={kind === 'gig' ? 'The Crown' : kind === 'practice' ? 'Rehearsal room' : ''}
				class="{field} mt-1"
			/>
		</label>

		<label class="block">
			<span class={fieldLabel}>Name <span class="font-normal">(optional)</span></span>
			<input
				type="text"
				bind:value={title}
				maxlength="120"
				placeholder={kind === 'gig'
					? 'Album launch'
					: kind === 'practice'
						? 'Practice'
						: 'Photo shoot'}
				class="{field} mt-1"
			/>
		</label>

		{#if kind === 'gig'}
			<div>
				<label class="block">
					<span class={fieldLabel}>Setlist <span class="font-normal">(optional)</span></span>
					<select
						value={setlistId}
						onchange={(e) => pickSetlist(e.currentTarget.value)}
						aria-describedby="{uid}-setlist-hint"
						class="{field} mt-1"
					>
						<option value="">None yet</option>
						{#each choices as set (set.id)}
							<option value={set.id}>{set.name}</option>
						{/each}
					</select>
				</label>
				<p id="{uid}-setlist-hint" class="mt-1 text-xs text-surface-500 dark:text-surface-300">
					The set takes this gig's date and venue.
				</p>
			</div>
		{/if}

		<label class="block">
			<span class={fieldLabel}>Notes <span class="font-normal">(optional)</span></span>
			<textarea
				bind:value={notes}
				maxlength="2000"
				rows="3"
				placeholder={kind === 'gig' ? 'Load-in 6pm, bring the DI box' : ''}
				class="{field} mt-1 py-2"></textarea>
		</label>

		{#if error}
			<p role="alert" class="text-sm text-danger-600 dark:text-danger-300">{error}</p>
		{/if}

		<div class="flex justify-end gap-3">
			<button
				type="button"
				disabled={busy}
				class="rounded-lg px-4 py-2 text-sm font-medium text-surface-600 hover:text-surface-800 dark:text-surface-300 dark:hover:text-surface-200"
				onclick={() => dialogEl?.close()}
			>
				Cancel
			</button>
			<button type="submit" disabled={busy || !startsOn} class="{primaryButton} text-sm">
				{editing ? 'Save' : 'Add'}
			</button>
		</div>
	</form>
</dialog>
