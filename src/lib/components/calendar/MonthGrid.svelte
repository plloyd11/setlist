<script lang="ts">
	import type { OutDay } from '#lib/utils/calendar.js';
	import {
		byDay,
		dayTitle,
		eventLabel,
		monthGrid,
		monthOf,
		monthTitle,
		shortEventTime,
		weekdayNames
	} from '#lib/utils/calendar.js';
	import Faces from './Faces.svelte';
	import {
		KIND_CHIPS,
		KIND_DOTS,
		nameList,
		type CalendarEvent,
		type CalendarMember,
		type SetlistGig
	} from './shared.js';

	let {
		month,
		today,
		selected,
		events,
		setlistGigs,
		out,
		members,
		onselect
	}: {
		month: string;
		today: string;
		selected: string;
		events: CalendarEvent[];
		setlistGigs: SetlistGig[];
		out: OutDay[];
		members: CalendarMember[];
		onselect: (date: string) => void;
	} = $props();

	/** Chips a cell shows before it says how many more */
	const CHIPS = 2;

	const heads = weekdayNames('short');
	const narrowHeads = weekdayNames('narrow');

	let days = $derived(monthGrid(month));
	let eventsByDay = $derived(byDay(events.map((event) => ({ ...event, day: event.starts_on }))));
	let gigsByDay = $derived(byDay(setlistGigs.map((gig) => ({ ...gig, day: gig.date }))));
	let outByDay = $derived(byDay(out));
	let memberById = $derived(new Map(members.map((m) => [m.id, m])));

	type Entry = { key: string; kind: CalendarEvent['kind']; text: string; time: string | null };

	function entriesOf(date: string): Entry[] {
		const entries: Entry[] = (eventsByDay.get(date) ?? []).map((event) => ({
			key: event.id,
			kind: event.kind,
			text: eventLabel(event),
			time: shortEventTime(event.start_time)
		}));
		for (const gig of gigsByDay.get(date) ?? []) {
			entries.push({ key: `set-${gig.id}`, kind: 'gig', text: gig.name, time: null });
		}
		return entries;
	}

	function whoIsOut(date: string): CalendarMember[] {
		return (outByDay.get(date) ?? [])
			.map((row) => memberById.get(row.user_id))
			.filter((m): m is CalendarMember => !!m);
	}

	function cellLabel(date: string, entries: Entry[], away: CalendarMember[]): string {
		const parts = [dayTitle(date)];
		if (date === today) parts.push('today');
		for (const entry of entries)
			parts.push(entry.time ? `${entry.text}, ${entry.time}` : entry.text);
		if (away.length) parts.push(`${nameList(away.map((m) => (m.isMe ? 'you' : m.name)))} out`);
		return parts.join('. ');
	}
</script>

<div>
	<!-- Column heads: the buttons' labels carry the weekday, so these are for the eye -->
	<div
		class="grid grid-cols-7 border-b border-surface-200 dark:border-surface-700"
		aria-hidden="true"
	>
		{#each heads as head, i (i)}
			<span
				class="px-1.5 py-2 text-center text-xs font-medium text-surface-500 sm:px-2 sm:text-left dark:text-surface-300"
			>
				<span class="sm:hidden">{narrowHeads[i]}</span>
				<span class="hidden sm:inline">{head}</span>
			</span>
		{/each}
	</div>

	<ol class="grid grid-cols-7" aria-label={monthTitle(month)}>
		{#each days as date, i (date)}
			{@const entries = entriesOf(date)}
			{@const away = whoIsOut(date)}
			{@const inMonth = monthOf(date) === month}
			{@const isSelected = date === selected}
			{@const isToday = date === today}
			<li
				class="min-w-0 border-surface-200 dark:border-surface-700 {i % 7 !== 6
					? 'border-r'
					: ''} {i < 35 ? 'border-b' : ''}"
			>
				<button
					type="button"
					data-date={date}
					aria-pressed={isSelected}
					aria-current={isToday ? 'date' : undefined}
					aria-label={cellLabel(date, entries, away)}
					onclick={() => onselect(date)}
					class="focus-inset relative flex h-full min-h-14 w-full flex-col items-stretch gap-1 p-1 text-left transition-colors duration-150 sm:min-h-24 sm:p-1.5 xl:min-h-28 {away.length
						? 'out-hatch'
						: ''} {inMonth
						? 'hover:bg-surface-100 dark:hover:bg-surface-700/50'
						: 'bg-surface-100/60 hover:bg-surface-100 dark:bg-surface-900/40 dark:hover:bg-surface-700/50'}"
				>
					<!-- Selected: a copper frame inside the cell, so neighbours don't shift -->
					{#if isSelected}
						<span
							class="pointer-events-none absolute inset-0 border-2 border-accent-500 dark:border-accent-400"
							aria-hidden="true"
						></span>
					{/if}

					<span class="flex items-center justify-between gap-1">
						<span
							class="flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs sm:text-sm {isToday
								? 'bg-accent-500 font-semibold text-white'
								: inMonth
									? date < today
										? 'text-surface-500 dark:text-surface-300'
										: 'font-medium text-surface-900 dark:text-surface-100'
									: 'text-surface-400 dark:text-surface-500'}"
						>
							{Number(date.slice(8))}
						</span>
						{#if away.length}
							<span class="hidden sm:block">
								<Faces people={away} max={2} ring="ring-surface-50 dark:ring-surface-800" />
							</span>
						{/if}
					</span>

					<!-- Wider screens: what's on, as chips -->
					{#if entries.length}
						<span class="hidden min-w-0 flex-col gap-0.5 sm:flex">
							{#each entries.slice(0, CHIPS) as entry (entry.key)}
								<span
									class="block truncate rounded px-1.5 py-0.5 text-[0.6875rem] leading-tight font-medium {KIND_CHIPS[
										entry.kind
									]}"
								>
									{#if entry.time}<span class="opacity-75">{entry.time}</span>{/if}
									{entry.text}
								</span>
							{/each}
							{#if entries.length > CHIPS}
								<span class="px-1.5 text-[0.6875rem] text-surface-500 dark:text-surface-300">
									+{entries.length - CHIPS} more
								</span>
							{/if}
						</span>

						<!-- A phone: a dot each -->
						<span class="flex flex-wrap gap-1 px-1 sm:hidden">
							{#each entries.slice(0, 3) as entry (entry.key)}
								<span class="h-1.5 w-1.5 rounded-full {KIND_DOTS[entry.kind]}"></span>
							{/each}
						</span>
					{/if}
				</button>
			</li>
		{/each}
	</ol>
</div>

<style>
	/* Someone's out: the day is struck through with a fine hatch, so the nights the whole
	   band can do are the clean ones. Steel, not red: being away isn't an error. */
	.out-hatch {
		background-image: repeating-linear-gradient(
			135deg,
			transparent 0 7px,
			color-mix(in oklab, var(--color-surface-400) 35%, transparent) 7px 8px
		);
	}
</style>
