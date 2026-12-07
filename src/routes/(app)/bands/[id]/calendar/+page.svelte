<script lang="ts">
	import { onMount } from 'svelte';
	import { deserialize } from '$app/forms';
	import { goto, invalidateAll, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import CalendarFeed from '#lib/components/calendar/CalendarFeed.svelte';
	import DayPanel from '#lib/components/calendar/DayPanel.svelte';
	import DaysOffDialog from '#lib/components/calendar/DaysOffDialog.svelte';
	import EventDialog from '#lib/components/calendar/EventDialog.svelte';
	import MonthGrid from '#lib/components/calendar/MonthGrid.svelte';
	import OpenDates from '#lib/components/calendar/OpenDates.svelte';
	import YourDaysOff from '#lib/components/calendar/YourDaysOff.svelte';
	import type { CalendarEvent, SetlistGig } from '#lib/components/calendar/shared.js';
	import {
		panel,
		primaryButton,
		secondaryButton
	} from '#lib/components/practice/practiceStyles.js';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { markCalendarRead } from '#lib/stores/notifications.svelte.js';
	import {
		addMonths,
		calendarHref,
		eventLabel,
		monthGrid,
		monthOf,
		monthTitle,
		type OutSpan
	} from '#lib/utils/calendar.js';
	import { rememberTimeZone } from '#lib/utils/gigDate.js';

	let { data } = $props();

	let toast: Toast;
	let confirmDialog: ConfirmDialog;
	let eventDialog: EventDialog;
	let daysOffDialog: DaysOffDialog;

	onMount(() => {
		// The server needs to know what day it is here, or tonight is tomorrow by 7pm in the US
		if (rememberTimeZone(data.timeZone)) void invalidateAll();
	});

	// Opening the calendar is seeing what's changed on it. An effect, not the load: links
	// preload on hover, and hovering isn't reading.
	let bandId = $derived(data.band.id);
	$effect(() => {
		void markCalendarRead(bandId);
	});

	// The picked day is the page's own: a click doesn't need the server. A link to a day
	// or another month (the load's answer changing) moves it.
	// svelte-ignore state_referenced_locally
	let selected = $state(data.selected);
	// svelte-ignore state_referenced_locally
	let lastServerSelected = data.selected;
	$effect(() => {
		if (data.selected !== lastServerSelected) {
			lastServerSelected = data.selected;
			selected = data.selected;
		}
	});

	let grid = $derived(monthGrid(data.month));
	let isThisMonth = $derived(monthOf(data.today) === data.month);
	let me = $derived(data.members.find((m) => m.isMe) ?? null);

	let dayEvents = $derived(data.events.filter((e) => e.starts_on === selected));
	let dayGigs = $derived(data.setlistGigs.filter((g) => g.date === selected));
	let dayOut = $derived(data.out.filter((row) => row.day === selected));

	function pick(date: string) {
		if (date >= grid[0] && date <= grid[grid.length - 1]) {
			selected = date;
			return;
		}
		void goto(calendarHref(data.band.id, { on: date }), { reset: false });
	}

	async function postAction(
		action: string,
		fields: Record<string, string> = {}
	): Promise<{ error: string } | { data: Record<string, unknown> }> {
		const body = new FormData();
		for (const [key, value] of Object.entries(fields)) body.set(key, value);
		try {
			const response = await fetch(`?/${action}`, { method: 'POST', body });
			const result = deserialize(await response.text());
			if (result.type === 'success') {
				await refreshAll();
				return { data: (result.data ?? {}) as Record<string, unknown> };
			}
			if (result.type === 'failure') {
				return {
					error: String((result.data as { error?: string })?.error ?? 'Something went wrong')
				};
			}
		} catch {
			return { error: "Couldn't reach Setlist. Check your connection and try again." };
		}
		return { error: 'Something went wrong' };
	}

	const errorOf = (result: Awaited<ReturnType<typeof postAction>>) =>
		'error' in result ? result.error : null;

	async function saveEvent(fields: Record<string, string>) {
		const err = errorOf(await postAction('saveEvent', fields));
		if (!err) {
			toast.show(fields.id ? 'Saved' : 'Added to the calendar', { variant: 'success' });
			if (fields.starts_on) pick(fields.starts_on);
		}
		return err;
	}

	async function deleteEvent(event: CalendarEvent) {
		const ok = await confirmDialog.confirm(
			`Remove ${eventLabel(event)}?`,
			event.setlist_id
				? 'The band is told it is off, and its setlist loses the date.'
				: 'The band is told it is off.',
			{ confirmLabel: 'Remove' }
		);
		if (!ok) return;
		const err = errorOf(await postAction('deleteEvent', { id: event.id }));
		toast.show(err ?? 'Removed', { variant: err ? 'error' : 'success' });
	}

	function attach(gig: SetlistGig) {
		eventDialog.open({ date: gig.date, kind: 'gig', setlistId: gig.id, location: gig.venue });
	}

	async function markDays(fields: { from: string; to: string; note: string }) {
		const err = errorOf(await postAction('markOut', fields));
		if (!err) toast.show('Marked', { variant: 'success' });
		return err;
	}

	async function freeSpan(span: OutSpan) {
		const err = errorOf(await postAction('clearOut', { from: span.from, to: span.to }));
		toast.show(err ?? 'Freed up', { variant: err ? 'error' : 'success' });
	}

	async function createFeed() {
		const err = errorOf(await postAction('createFeed'));
		if (err) toast.show(err, { variant: 'error' });
	}

	async function resetFeed() {
		const ok = await confirmDialog.confirm(
			'Reset your link?',
			"The old link stops working, and calendars subscribed to it stop updating. You'll need to subscribe again with the new one.",
			{ confirmLabel: 'Reset link' }
		);
		if (!ok) return;
		const err = errorOf(await postAction('resetFeed'));
		toast.show(err ?? 'New link made', { variant: err ? 'error' : 'success' });
	}

	const stepButton =
		'focus-live flex h-9 w-9 items-center justify-center rounded-lg border border-surface-300 text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700 pointer-coarse:h-11 pointer-coarse:w-11';
</script>

<svelte:head>
	<title>Calendar · {data.band.name} · Setlist</title>
</svelte:head>

{#snippet chevron(d: string)}
	<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
		<path
			{d}
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

<div class="page-frame">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="font-display text-3xl text-surface-900 dark:text-surface-100">Calendar</h1>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class={secondaryButton}
				onclick={() => daysOffDialog.open({ from: selected >= data.today ? selected : data.today })}
			>
				Mark days off
			</button>
			<button
				type="button"
				class="{primaryButton} text-sm"
				onclick={() => eventDialog.open({ date: selected })}
			>
				Add gig or practice
			</button>
		</div>
	</div>

	<div
		class="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
	>
		<div class="flex min-w-0 flex-col gap-4">
			<div class="{panel} overflow-hidden">
				<div
					class="flex items-center justify-between gap-3 border-b border-surface-200 px-4 py-3 dark:border-surface-700"
				>
					<h2
						class="font-display text-xl leading-tight font-semibold text-surface-900 dark:text-surface-100"
						aria-live="polite"
					>
						{monthTitle(data.month)}
					</h2>
					<div class="flex items-center gap-1.5">
						{#if !isThisMonth}
							<a
								href={calendarHref(data.band.id)}
								data-sveltekit-noscroll
								class="focus-live hit-44 mr-1.5 rounded-md text-sm font-medium text-accent-600 hover:underline dark:text-accent-300"
							>
								Today
							</a>
						{/if}
						<a
							href={calendarHref(data.band.id, { month: addMonths(data.month, -1) })}
							aria-label="The month before"
							data-sveltekit-noscroll
							data-sveltekit-keepfocus
							class={stepButton}
						>
							{@render chevron('M10 3.5 5.5 8l4.5 4.5')}
						</a>
						<a
							href={calendarHref(data.band.id, { month: addMonths(data.month, 1) })}
							aria-label="The month after"
							data-sveltekit-noscroll
							data-sveltekit-keepfocus
							class={stepButton}
						>
							{@render chevron('M6 3.5 10.5 8 6 12.5')}
						</a>
					</div>
				</div>
				<MonthGrid
					month={data.month}
					today={data.today}
					{selected}
					events={data.events}
					setlistGigs={data.setlistGigs}
					out={data.out}
					members={data.members}
					onselect={pick}
				/>
			</div>
			<p class="text-xs text-surface-500 dark:text-surface-300">
				A struck-through day has someone out. The clean ones, the whole band can do.
			</p>
		</div>

		<div class="flex min-w-0 flex-col gap-8">
			<DayPanel
				date={selected}
				today={data.today}
				bandId={data.band.id}
				events={dayEvents}
				setlistGigs={dayGigs}
				out={dayOut}
				members={data.members}
				onadd={() => eventDialog.open({ date: selected })}
				onedit={(event) => eventDialog.open({ event })}
				ondelete={deleteEvent}
				onattach={attach}
				onmarkout={(note) => markDays({ from: selected, to: selected, note })}
				onfree={() => postAction('clearOut', { from: selected, to: selected }).then(errorOf)}
			/>

			<OpenDates
				today={data.today}
				events={data.events}
				setlistGigs={data.setlistGigs}
				out={data.out}
				onpick={pick}
			/>

			{#if me}
				<YourDaysOff days={data.ownDaysOff} onremove={freeSpan} />
			{/if}

			<CalendarFeed
				token={data.feedToken}
				origin={page.url.origin}
				oncreate={createFeed}
				onreset={resetFeed}
			/>
		</div>
	</div>
</div>

<EventDialog bind:this={eventDialog} setlists={data.setlists} onsave={saveEvent} />
<DaysOffDialog bind:this={daysOffDialog} onsave={markDays} />
<ConfirmDialog bind:this={confirmDialog} />
<Toast bind:this={toast} />
