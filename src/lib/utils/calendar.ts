/**
 * The band calendar's rules. Dates are plain days (YYYY-MM-DD) and times are wall clock
 * ("HH:MM") where the band is, like a setlist's gig_date, so everything here is arithmetic
 * on days, done in UTC so nothing shifts with the reader's time zone. The day maths is the
 * practice log's (`practiceLog.ts`), not a second copy.
 */
import type { BandEventKind } from '#lib/types/database.js';
import { formatGigDate } from '#lib/utils/gigDate.js';
import { addDays, logDate } from '#lib/utils/practiceLog.js';

export const EVENT_KINDS = ['gig', 'practice', 'other'] as const satisfies readonly BandEventKind[];

export const KIND_NAMES: Record<BandEventKind, string> = {
	gig: 'Gig',
	practice: 'Practice',
	other: 'Other'
};

export const isEventKind = (value: string | null | undefined): value is BandEventKind =>
	EVENT_KINDS.includes(value as BandEventKind);

/** How far ahead Open dates looks for a night the whole band can do */
export const OPEN_DAYS = 90;

const format = (date: string, options: Intl.DateTimeFormatOptions) =>
	logDate(date).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });

// ---- Months ----

export const isMonth = (value: string | null | undefined): value is string =>
	!!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export const monthOf = (date: string): string => date.slice(0, 7);

export function addMonths(month: string, months: number): string {
	const [y, m] = month.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 7);
}

/** Monday 0 to Sunday 6, as the grid's columns run */
export const weekdayOf = (date: string): number => (logDate(date).getUTCDay() + 6) % 7;

/** Six weeks from the Monday on or before the 1st: every month fits, and the grid never jumps */
export function monthGrid(month: string): string[] {
	const first = `${month}-01`;
	const start = addDays(first, -weekdayOf(first));
	return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** "December 2026" */
export const monthTitle = (month: string): string =>
	format(`${month}-01`, { month: 'long', year: 'numeric' });

/** The grid's column heads, Monday first, in the reader's language. 2024-01-01 was a Monday. */
export const weekdayNames = (style: 'short' | 'narrow' = 'short'): string[] =>
	Array.from({ length: 7 }, (_, i) => format(addDays('2024-01-01', i), { weekday: style }));

/** "Saturday, December 12" */
export const dayTitle = (date: string): string =>
	format(date, { weekday: 'long', month: 'long', day: 'numeric' });

// ---- Events ----

/** "19:30" or Postgres's "19:30:00" as the reader writes a time: "7:30 PM", "19:30" */
export function formatEventTime(time: string | null | undefined): string | null {
	if (!time) return null;
	const [h, m] = time.split(':').map(Number);
	if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
	return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(undefined, {
		hour: 'numeric',
		minute: '2-digit',
		timeZone: 'UTC'
	});
}

/**
 * As short as a cell's chip can take it: "7 PM" on the hour where clocks run to twelve,
 * else the whole time ("7:30 PM", "19:00").
 */
export function shortEventTime(time: string | null | undefined): string | null {
	if (!time) return null;
	const [h, m] = time.split(':').map(Number);
	if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
	const hour12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
	if (m !== 0 || !hour12) return formatEventTime(time);
	return new Date(Date.UTC(2000, 0, 1, h)).toLocaleTimeString(undefined, {
		hour: 'numeric',
		timeZone: 'UTC'
	});
}

/** A time input's value: "HH:MM", or empty */
export const timeInputValue = (time: string | null | undefined): string =>
	time ? time.slice(0, 5) : '';

/** "7:30 PM – 11:00 PM", or just the start, or null for an event with no time */
export function eventTimes(event: {
	start_time: string | null;
	end_time?: string | null;
}): string | null {
	const start = formatEventTime(event.start_time);
	if (!start) return null;
	const end = formatEventTime(event.end_time);
	return end ? `${start} – ${end}` : start;
}

/** What an event is called: its title, else "Gig at The Crown", else its kind */
export function eventLabel(event: {
	kind: BandEventKind;
	title: string | null;
	location: string | null;
}): string {
	if (event.title) return event.title;
	if (event.kind === 'gig') return event.location ? `Gig at ${event.location}` : 'Gig';
	return event.kind === 'practice' ? 'Practice' : 'Event';
}

/** Whether the kind's chip would only repeat the name beside it ("Practice", "Practice") */
export const kindIsLabel = (event: {
	kind: BandEventKind;
	title: string | null;
	location: string | null;
}): boolean => eventLabel(event) === KIND_NAMES[event.kind];

/** Earliest first; on one day, untimed (all day) first, then by start */
export function compareEvents(
	a: { starts_on: string; start_time: string | null },
	b: { starts_on: string; start_time: string | null }
): number {
	return (
		a.starts_on.localeCompare(b.starts_on) || (a.start_time ?? '').localeCompare(b.start_time ?? '')
	);
}

// ---- Who's out ----

export interface OutDay {
	user_id: string;
	day: string;
	note: string | null;
}

/** One member's run of days off with one note: "Mon 14 – Sun 20, holiday" */
export interface OutSpan {
	userId: string;
	from: string;
	to: string;
	note: string | null;
	days: number;
}

export function outSpans(rows: OutDay[]): OutSpan[] {
	const sorted = [...rows].sort(
		(a, b) => a.user_id.localeCompare(b.user_id) || a.day.localeCompare(b.day)
	);
	const spans: OutSpan[] = [];
	for (const row of sorted) {
		const last = spans.at(-1);
		if (
			last &&
			last.userId === row.user_id &&
			addDays(last.to, 1) === row.day &&
			last.note === row.note
		) {
			last.to = row.day;
			last.days++;
		} else {
			spans.push({ userId: row.user_id, from: row.day, to: row.day, note: row.note, days: 1 });
		}
	}
	return spans.sort((a, b) => a.from.localeCompare(b.from) || a.userId.localeCompare(b.userId));
}

/** "Sat, Dec 12", or "Mon, Dec 14 – Sun, Dec 20" */
export const spanTitle = (from: string, to: string): string =>
	from === to ? formatGigDate(from) : `${formatGigDate(from)} – ${formatGigDate(to)}`;

/** Each day's rows, so a cell can ask who's out */
export function byDay<T extends { day: string }>(rows: T[]): Map<string, T[]> {
	const days = new Map<string, T[]>();
	for (const row of rows) {
		const list = days.get(row.day);
		if (list) list.push(row);
		else days.set(row.day, [row]);
	}
	return days;
}

/**
 * The next dates the whole band can do: on one of the chosen weekdays, with nobody out
 * and nothing booked. What a band looks at before saying yes to a show.
 */
export function openDates(o: {
	from: string;
	days: number;
	weekdays: ReadonlySet<number>;
	out: ReadonlySet<string>;
	booked: ReadonlySet<string>;
	limit: number;
}): string[] {
	const found: string[] = [];
	for (let i = 0; i < o.days && found.length < o.limit; i++) {
		const date = addDays(o.from, i);
		if (!o.weekdays.has(weekdayOf(date))) continue;
		if (o.out.has(date) || o.booked.has(date)) continue;
		found.push(date);
	}
	return found;
}

// ---- Links ----

/** A band's calendar, opened on a day (and so on its month) */
export function calendarHref(bandId: string, at?: { on?: string; month?: string }): string {
	const params = new URLSearchParams();
	if (at?.month) params.set('month', at.month);
	if (at?.on) params.set('on', at.on);
	const query = params.toString();
	return `/bands/${bandId}/calendar${query ? `?${query}` : ''}`;
}
