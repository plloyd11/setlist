<script lang="ts">
	import { panel, panelRows, sectionHeading } from '#lib/components/practice/practiceStyles.js';
	import { OPEN_DAYS, openDates, weekdayNames, type OutDay } from '#lib/utils/calendar.js';
	import { formatGigDate, gigCountdown } from '#lib/utils/gigDate.js';
	import type { CalendarEvent, SetlistGig } from './shared.js';

	let {
		today,
		events,
		setlistGigs,
		out,
		onpick
	}: {
		today: string;
		events: CalendarEvent[];
		setlistGigs: SetlistGig[];
		out: OutDay[];
		onpick: (date: string) => void;
	} = $props();

	const uid = $props.id();
	/** Enough to choose from without becoming a second calendar */
	const SHOWN = 6;
	const names = weekdayNames('short');

	// Friday and Saturday: the nights shows happen. Held in the page, like the log's filter.
	let weekdays = $state(new Set([4, 5]));

	function toggle(day: number) {
		const next = new Set(weekdays);
		if (next.has(day)) next.delete(day);
		else next.add(day);
		weekdays = next;
	}

	let dates = $derived(
		openDates({
			from: today,
			days: OPEN_DAYS,
			weekdays,
			out: new Set(out.map((row) => row.day)),
			booked: new Set([...events.map((e) => e.starts_on), ...setlistGigs.map((g) => g.date)]),
			limit: SHOWN
		})
	);
</script>

<section aria-labelledby="{uid}-title">
	<h2 id="{uid}-title" class={sectionHeading}>Open dates</h2>
	<p class="mt-0.5 text-sm text-surface-500 dark:text-surface-300">
		Nobody's out and nothing's booked.
	</p>

	<div role="group" aria-label="Which days" class="mt-3 flex flex-wrap gap-1">
		{#each names as name, day (day)}
			<button
				type="button"
				aria-pressed={weekdays.has(day)}
				onclick={() => toggle(day)}
				class="focus-live rounded-full border px-2 py-1 text-xs font-medium transition-colors duration-150 {weekdays.has(
					day
				)
					? 'border-accent-500 bg-accent-500 text-white'
					: 'border-surface-300 text-surface-700 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-700'}"
			>
				{name}
			</button>
		{/each}
	</div>

	{#if weekdays.size === 0}
		<p class="mt-3 text-sm text-surface-500 dark:text-surface-300">Pick a day of the week.</p>
	{:else if dates.length === 0}
		<p class="mt-3 text-sm text-surface-500 dark:text-surface-300">
			None in the next {OPEN_DAYS} days.
		</p>
	{:else}
		<ul class="mt-3 {panel} {panelRows} overflow-hidden" data-testid="open-dates">
			{#each dates as date (date)}
				<li>
					<button
						type="button"
						data-date={date}
						onclick={() => onpick(date)}
						class="focus-inset flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left transition-colors duration-150 hover:bg-surface-100 dark:hover:bg-surface-700/50"
					>
						<span class="text-sm font-medium text-surface-900 dark:text-surface-100">
							{formatGigDate(date)}
						</span>
						<span class="text-xs text-surface-500 dark:text-surface-300">
							{date === today ? 'Today' : gigCountdown(date, today)}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</section>
