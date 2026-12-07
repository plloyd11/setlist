/**
 * What the band calendar's form actions accept. The database checks the same limits;
 * these turn a bad field into a message instead of a constraint error.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BandEventKind } from '#lib/types/database.js';
import { isEventKind } from '#lib/utils/calendar.js';
import { daysBetween, isLogDate } from '#lib/utils/practiceLog.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const TITLE_MAX = 120;
export const LOCATION_MAX = 200;
export const NOTES_MAX = 2000;
export const OUT_NOTE_MAX = 200;
/** A tour can be long, but a run of days off is at most a year */
export const MAX_SPAN_DAYS = 366;

export const isUuid = (value: string | null | undefined): value is string =>
	!!value && UUID_RE.test(value);

const text = (form: FormData, name: string) => ((form.get(name) as string | null) ?? '').trim();

export interface EventInput {
	/** Null for a new event */
	id: string | null;
	kind: BandEventKind;
	title: string | null;
	starts_on: string;
	start_time: string | null;
	end_time: string | null;
	location: string | null;
	notes: string | null;
	setlist_id: string | null;
}

export function parseEventForm(form: FormData): { event: EventInput } | { error: string } {
	const id = text(form, 'id');
	if (id && !isUuid(id)) return { error: 'That event could not be found' };

	const kind = text(form, 'kind');
	if (!isEventKind(kind)) return { error: 'Pick gig, practice or other' };

	const startsOn = text(form, 'starts_on');
	if (!isLogDate(startsOn)) return { error: 'Pick a date' };

	const startTime = text(form, 'start_time');
	const endTime = text(form, 'end_time');
	if (startTime && !TIME_RE.test(startTime)) return { error: 'That start time looks wrong' };
	if (endTime && !TIME_RE.test(endTime)) return { error: 'That end time looks wrong' };
	if (endTime && !startTime) return { error: 'Add a start time before an end time' };

	const title = text(form, 'title');
	if (title.length > TITLE_MAX) return { error: `Keep the name under ${TITLE_MAX} characters` };
	const location = text(form, 'location');
	if (location.length > LOCATION_MAX) {
		return { error: `Keep the place under ${LOCATION_MAX} characters` };
	}
	const notes = text(form, 'notes');
	if (notes.length > NOTES_MAX) return { error: `Keep the notes under ${NOTES_MAX} characters` };

	// Only a gig plays a set; switching a gig to a practice lets its set go
	const setlistId = kind === 'gig' ? text(form, 'setlist_id') : '';
	if (setlistId && !isUuid(setlistId)) return { error: 'That setlist could not be found' };

	return {
		event: {
			id: id || null,
			kind,
			title: title || null,
			starts_on: startsOn,
			start_time: startTime || null,
			end_time: endTime || null,
			location: location || null,
			notes: notes || null,
			setlist_id: setlistId || null
		}
	};
}

/** A run of days, first to last. "to" left out means the one day. */
export function parseDayRange(form: FormData): { from: string; to: string } | { error: string } {
	const from = text(form, 'from');
	const to = text(form, 'to') || from;
	if (!isLogDate(from) || !isLogDate(to)) return { error: 'Pick the days' };
	if (to < from) return { error: 'The last day comes after the first' };
	if (daysBetween(from, to) >= MAX_SPAN_DAYS) return { error: 'Pick up to a year at a time' };
	return { from, to };
}

export function parseOutNote(form: FormData): { note: string | null } | { error: string } {
	const note = text(form, 'note');
	if (note.length > OUT_NOTE_MAX) {
		return { error: `Keep the note under ${OUT_NOTE_MAX} characters` };
	}
	return { note: note || null };
}

/**
 * The calendar gig a set is on, if any. That gig owns the set's date and venue: setlist
 * pages show them read-only and their update actions leave them alone.
 */
export async function setlistGig(supabase: SupabaseClient, setlistId: string) {
	const { data } = await supabase
		.from('band_events')
		.select('id, starts_on, start_time, location')
		.eq('setlist_id', setlistId)
		.maybeSingle();
	return (data ?? null) as {
		id: string;
		starts_on: string;
		start_time: string | null;
		location: string | null;
	} | null;
}

/**
 * Takes a gig's date and venue out of a set's updates when the set is on a calendar gig.
 * Returns false when nothing else was asked for, so the caller can say why.
 */
export async function keepGigFields(
	supabase: SupabaseClient,
	setlistId: string,
	updates: Record<string, unknown>
): Promise<boolean> {
	if (!('gig_date' in updates) && !('venue' in updates)) return true;
	if (!(await setlistGig(supabase, setlistId))) return true;
	delete updates.gig_date;
	delete updates.venue;
	return Object.keys(updates).length > 0;
}
