<script lang="ts">
	import {
		fieldLabel,
		field,
		panel,
		primaryButton,
		secondaryButton
	} from '#lib/components/practice/practiceStyles.js';
	import {
		KIND_NAMES,
		dayTitle,
		eventLabel,
		eventTimes,
		kindIsLabel,
		type OutDay
	} from '#lib/utils/calendar.js';
	import { gigCountdown } from '#lib/utils/gigDate.js';
	import Faces from './Faces.svelte';
	import {
		KIND_CHIPS,
		nameList,
		type CalendarEvent,
		type CalendarMember,
		type SetlistGig
	} from './shared.js';

	let {
		date,
		today,
		bandId,
		events,
		setlistGigs,
		out,
		members,
		onadd,
		onedit,
		ondelete,
		onattach,
		onmarkout,
		onfree
	}: {
		date: string;
		today: string;
		bandId: string;
		events: CalendarEvent[];
		setlistGigs: SetlistGig[];
		out: OutDay[];
		members: CalendarMember[];
		onadd: () => void;
		onedit: (event: CalendarEvent) => void;
		ondelete: (event: CalendarEvent) => void;
		onattach: (gig: SetlistGig) => void;
		onmarkout: (note: string) => Promise<string | null>;
		onfree: () => Promise<string | null>;
	} = $props();

	const uid = $props.id();

	let memberById = $derived(new Map(members.map((m) => [m.id, m])));
	let away = $derived(
		out
			.map((row) => ({ member: memberById.get(row.user_id), note: row.note }))
			.filter((row): row is { member: CalendarMember; note: string | null } => !!row.member)
	);
	let mine = $derived(away.find((row) => row.member.isMe) ?? null);
	let others = $derived(away.filter((row) => !row.member.isMe));
	let isPast = $derived(date < today);
	let when = $derived(date === today ? 'Today' : isPast ? null : gigCountdown(date, today));

	// Saying you can't make it takes a note, so it opens before it saves
	let marking = $state(false);
	let note = $state('');
	let busy = $state(false);
	let error = $state('');

	// A different day starts fresh
	$effect(() => {
		void date;
		marking = false;
		note = '';
		error = '';
	});

	async function run(task: () => Promise<string | null>) {
		if (busy) return;
		busy = true;
		error = (await task()) ?? '';
		busy = false;
		if (!error) {
			marking = false;
			note = '';
		}
	}

	// "Gig at The Crown" already says where
	const labelHasPlace = (event: CalendarEvent) => event.kind === 'gig' && !event.title;

	const smallAction =
		'focus-live rounded-md px-2 py-1 text-sm font-medium text-surface-600 transition-colors duration-150 hover:bg-surface-100 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100';
</script>

<section aria-labelledby="{uid}-title" class="{panel} p-4" data-testid="day-panel">
	<div class="flex items-baseline justify-between gap-3">
		<h2
			id="{uid}-title"
			class="font-display text-lg leading-tight font-semibold text-surface-900 dark:text-surface-100"
		>
			{dayTitle(date)}
		</h2>
		{#if when}
			<span class="shrink-0 text-xs text-surface-500 dark:text-surface-300">{when}</span>
		{/if}
	</div>

	<!-- What's on -->
	{#if events.length || setlistGigs.length}
		<ul class="mt-3 divide-y divide-surface-200 dark:divide-surface-700">
			{#each events as event (event.id)}
				{@const times = eventTimes(event)}
				<li class="py-3 first:pt-0">
					<div class="flex items-start gap-2">
						{#if !kindIsLabel(event)}
							<span
								class="mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium {KIND_CHIPS[
									event.kind
								]}"
							>
								{KIND_NAMES[event.kind]}
							</span>
						{/if}
						<div class="min-w-0 flex-1">
							<p class="font-medium break-words text-surface-900 dark:text-surface-100">
								{eventLabel(event)}
							</p>
							<p class="text-sm text-surface-600 dark:text-surface-300">
								{[times ?? 'All day', labelHasPlace(event) ? null : event.location]
									.filter(Boolean)
									.join(' · ')}
							</p>
						</div>
					</div>
					{#if event.setlist_id}
						<a
							href="/bands/{bandId}/setlists/{event.setlist_id}"
							class="focus-live hit-44 mt-1.5 inline-block rounded text-sm font-medium text-accent-600 hover:underline dark:text-accent-300"
						>
							Setlist: {event.setlistName ?? 'Open'}
						</a>
					{/if}
					{#if event.notes}
						<p class="mt-1.5 text-sm whitespace-pre-line text-surface-600 dark:text-surface-300">
							{event.notes}
						</p>
					{/if}
					{#if others.length && !isPast}
						<!-- The one red on the board: something's booked and someone can't make it -->
						<p class="mt-1.5 text-sm font-medium text-danger-600 dark:text-danger-300">
							{nameList(others.map((row) => row.member.name))} can't make it
						</p>
					{/if}
					<div class="mt-1.5 -ml-2 flex gap-1">
						<button
							type="button"
							class={smallAction}
							aria-label="Edit {eventLabel(event)}"
							onclick={() => onedit(event)}
						>
							Edit
						</button>
						<button
							type="button"
							class={smallAction}
							aria-label="Remove {eventLabel(event)}"
							onclick={() => ondelete(event)}
						>
							Remove
						</button>
					</div>
				</li>
			{/each}
			{#each setlistGigs as gig (gig.id)}
				<li class="py-3 first:pt-0">
					<div class="flex items-start gap-2">
						<span
							class="mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium {KIND_CHIPS.gig}"
						>
							Gig
						</span>
						<div class="min-w-0 flex-1">
							<a
								href="/bands/{bandId}/setlists/{gig.id}"
								class="focus-live rounded font-medium break-words text-surface-900 hover:underline dark:text-surface-100"
							>
								{gig.name}
							</a>
							<p class="text-sm text-surface-600 dark:text-surface-300">
								{gig.venue ?? 'From the setlist'}
							</p>
						</div>
					</div>
					<button type="button" class="{smallAction} mt-1.5 -ml-2" onclick={() => onattach(gig)}>
						Add time and details
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">Nothing booked.</p>
	{/if}

	<button type="button" class="{secondaryButton} mt-3 w-full" onclick={onadd}>
		Add to this day
	</button>

	<!-- Who's out -->
	<div class="mt-4 border-t border-surface-200 pt-4 dark:border-surface-700">
		{#if others.length}
			<ul class="flex flex-col gap-2" aria-label="Out this day">
				{#each others as row (row.member.id)}
					<li class="flex items-start gap-2 text-sm">
						<Faces people={[row.member]} />
						<span class="min-w-0 text-surface-700 dark:text-surface-200">
							<span class="font-medium">{row.member.name}</span> can't make it{#if row.note}<span
									class="text-surface-500 dark:text-surface-300"
								>
									· {row.note}</span
								>{/if}
						</span>
					</li>
				{/each}
			</ul>
		{:else if !mine}
			<p class="text-sm font-medium text-success-600 dark:text-success-300">
				The whole band is free.
			</p>
		{:else}
			<p class="text-sm text-surface-600 dark:text-surface-300">Everyone else is free.</p>
		{/if}

		<!-- Your own line -->
		{#if !isPast}
			<div class="mt-3">
				{#if mine}
					<div class="flex flex-wrap items-center justify-between gap-2">
						<p class="text-sm text-surface-700 dark:text-surface-200">
							You can't make it{#if mine.note}<span class="text-surface-500 dark:text-surface-300">
									· {mine.note}</span
								>{/if}
						</p>
						<button
							type="button"
							disabled={busy}
							class={secondaryButton}
							onclick={() => run(onfree)}
						>
							I'm free after all
						</button>
					</div>
				{:else if marking}
					<form
						onsubmit={(e) => {
							e.preventDefault();
							void run(() => onmarkout(note));
						}}
					>
						<label class="block" for="{uid}-note">
							<span class={fieldLabel}>Why? <span class="font-normal">(optional)</span></span>
						</label>
						<input
							id="{uid}-note"
							type="text"
							bind:value={note}
							maxlength="200"
							placeholder="Work, holiday, wedding"
							class="{field} mt-1"
						/>
						<div class="mt-2 flex gap-2">
							<button type="submit" disabled={busy} class="{primaryButton} flex-1 text-sm">
								I can't make it
							</button>
							<button
								type="button"
								disabled={busy}
								class={secondaryButton}
								onclick={() => (marking = false)}
							>
								Cancel
							</button>
						</div>
					</form>
				{:else}
					<button type="button" class="{secondaryButton} w-full" onclick={() => (marking = true)}>
						I can't make this day
					</button>
				{/if}
				{#if error}
					<p role="alert" class="mt-2 text-sm text-danger-600 dark:text-danger-300">{error}</p>
				{/if}
			</div>
		{/if}
	</div>
</section>
