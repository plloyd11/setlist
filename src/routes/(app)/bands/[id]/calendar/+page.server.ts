import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { BandEvent } from '#lib/types/database.js';
import { isUuid, parseDayRange, parseEventForm, parseOutNote } from '#lib/server/calendar.js';
import { OPEN_DAYS, isMonth, monthGrid, monthOf, type OutDay } from '#lib/utils/calendar.js';
import { TIME_ZONE_COOKIE, isTimeZone, todayInZone } from '#lib/utils/gigDate.js';
import { memberName } from '#lib/utils/memberName.js';
import { addDays, isLogDate } from '#lib/utils/practiceLog.js';

/** Your own days off listed under Your days off: plenty for a year of marking */
const MAX_OWN_DAYS = 400;

export const load: PageServerLoad = async ({
	params,
	url,
	cookies,
	locals: { supabase, safeGetSession }
}) => {
	const { session } = await safeGetSession();
	if (!session) throw error(401, 'Not authenticated');
	const userId = session.user.id;

	// "Today" is the musician's day, not the server's (Netlify runs on UTC)
	const zoneCookie = cookies.get(TIME_ZONE_COOKIE);
	const timeZone = isTimeZone(zoneCookie) ? zoneCookie : null;
	const today = todayInZone(timeZone);

	const onParam = url.searchParams.get('on');
	const on = isLogDate(onParam) ? onParam : null;
	const monthParam = url.searchParams.get('month');
	const month = isMonth(monthParam) ? monthParam : monthOf(on ?? today);
	const grid = monthGrid(month);
	const gridStart = grid[0];
	const gridEnd = grid[grid.length - 1];
	const selected =
		on && on >= gridStart && on <= gridEnd ? on : monthOf(today) === month ? today : `${month}-01`;

	// One range covers the grid and Open dates, which looks ahead from today
	const from = gridStart < today ? gridStart : today;
	const openEnd = addDays(today, OPEN_DAYS);
	const to = gridEnd > openEnd ? gridEnd : openEnd;

	const [membersRes, eventsRes, outRes, ownRes, setlistsRes, feedRes] = await Promise.all([
		supabase
			.from('band_members')
			.select('user_id, role, joined_at')
			.eq('band_id', params.id)
			.order('joined_at'),
		supabase
			.from('band_events')
			.select('*')
			.eq('band_id', params.id)
			.gte('starts_on', from)
			.lte('starts_on', to)
			.order('starts_on')
			.order('start_time', { nullsFirst: true }),
		supabase
			.from('band_unavailable_days')
			.select('user_id, day, note')
			.eq('band_id', params.id)
			.gte('day', from)
			.lte('day', to),
		supabase
			.from('band_unavailable_days')
			.select('user_id, day, note')
			.eq('band_id', params.id)
			.eq('user_id', userId)
			.gte('day', today)
			.order('day')
			.limit(MAX_OWN_DAYS),
		supabase
			.from('setlists')
			.select('id, name, gig_date, venue')
			.eq('band_id', params.id)
			.order('updated_at', { ascending: false }),
		supabase
			.from('band_calendar_feeds')
			.select('token')
			.eq('band_id', params.id)
			.eq('user_id', userId)
			.maybeSingle()
	]);

	// An empty calendar here would tell the band they've nothing booked
	if (eventsRes.error || outRes.error) {
		throw error(500, 'Could not load the calendar. Please try again.');
	}

	const memberRows = membersRes.data ?? [];
	const memberIds = memberRows.map((m) => m.user_id);
	// Profiles can't be embedded (FKs point at auth.users): two-step fetch
	const { data: profiles } = memberIds.length
		? await supabase.from('profiles').select('id, display_name, logo_url').in('id', memberIds)
		: { data: [] };
	const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
	const members = memberRows.map((m) => ({
		id: m.user_id,
		name: memberName(profileMap.get(m.user_id)),
		logoUrl: profileMap.get(m.user_id)?.logo_url ?? null,
		isMe: m.user_id === userId
	}));

	// Someone who has left keeps their rows, but they're nobody's problem now
	const current = new Set(memberIds);
	const out = ((outRes.data ?? []) as OutDay[]).filter((row) => current.has(row.user_id));

	const events = (eventsRes.data ?? []) as BandEvent[];
	const setlists = setlistsRes.data ?? [];
	const attached = new Map(
		events.filter((e) => e.setlist_id).map((e) => [e.setlist_id as string, e.id])
	);
	const setlistNames = new Map(setlists.map((s) => [s.id, s.name]));

	// A band set with a gig date that no calendar entry has taken on is still a gig
	const setlistGigs = setlists
		.filter((s) => s.gig_date && s.gig_date >= from && s.gig_date <= to && !attached.has(s.id))
		.map((s) => ({ id: s.id, name: s.name, date: s.gig_date as string, venue: s.venue }));

	return {
		today,
		timeZone,
		month,
		selected,
		members,
		events: events.map((e) => ({
			...e,
			setlistName: e.setlist_id ? (setlistNames.get(e.setlist_id) ?? null) : null
		})),
		setlistGigs,
		out,
		ownDaysOff: (ownRes.data ?? []) as OutDay[],
		setlists: setlists.map((s) => ({
			id: s.id,
			name: s.name,
			venue: s.venue,
			attachedTo: attached.get(s.id) ?? null
		})),
		feedToken: (feedRes.data?.token as string | undefined) ?? null
	};
};

/** A unique index means the set is already some other gig's */
const SETLIST_TAKEN = '23505';
/** The trigger's word for a set from outside the band */
const SETLIST_ELSEWHERE = '23514';

export const actions: Actions = {
	saveEvent: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const parsed = parseEventForm(await request.formData());
		if ('error' in parsed) return fail(400, { error: parsed.error });
		const { id, ...fields } = parsed.event;

		const query = id
			? supabase
					.from('band_events')
					.update({ ...fields, updated_at: new Date().toISOString() })
					.eq('id', id)
					.eq('band_id', params.id)
					.select('id')
			: supabase
					.from('band_events')
					.insert({ ...fields, band_id: params.id, created_by: session.user.id })
					.select('id');
		const { data, error: saveError } = await query;

		if (saveError) {
			if (saveError.code === SETLIST_TAKEN) {
				return fail(400, { error: 'That setlist is already on another gig' });
			}
			if (saveError.code === SETLIST_ELSEWHERE) {
				return fail(400, { error: "That setlist isn't one of this band's" });
			}
			return fail(500, { error: 'Could not save that. Try again.' });
		}
		if (!data?.length) return fail(404, { error: 'That event has gone' });
		return { saved: true, id: data[0].id as string };
	},

	deleteEvent: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const id = ((await request.formData()).get('id') as string | null) ?? '';
		if (!isUuid(id)) return fail(400, { error: 'That event could not be found' });

		const { data, error: deleteError } = await supabase
			.from('band_events')
			.delete()
			.eq('id', id)
			.eq('band_id', params.id)
			.select('id');
		if (deleteError) return fail(500, { error: 'Could not remove that. Try again.' });
		if (!data?.length) return fail(404, { error: 'That event has already gone' });
		return { deleted: true };
	},

	/** Days you can't make, one or a run of them, with an optional note */
	markOut: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const form = await request.formData();
		const range = parseDayRange(form);
		if ('error' in range) return fail(400, { error: range.error });
		const note = parseOutNote(form);
		if ('error' in note) return fail(400, { error: note.error });

		const { error: rpcError } = await supabase.rpc('mark_band_days_out', {
			p_band_id: params.id,
			p_from: range.from,
			p_to: range.to,
			p_note: note.note
		});
		if (rpcError) return fail(500, { error: 'Could not mark those days. Try again.' });
		return { marked: true };
	},

	/** Free up your own days. RLS means nobody else's go with them. */
	clearOut: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const range = parseDayRange(await request.formData());
		if ('error' in range) return fail(400, { error: range.error });

		const { error: deleteError } = await supabase
			.from('band_unavailable_days')
			.delete()
			.eq('band_id', params.id)
			.eq('user_id', session.user.id)
			.gte('day', range.from)
			.lte('day', range.to);
		if (deleteError) return fail(500, { error: 'Could not free those days. Try again.' });
		return { cleared: true };
	},

	createFeed: async ({ params, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const { data, error: insertError } = await supabase
			.from('band_calendar_feeds')
			.insert({ band_id: params.id })
			.select('token')
			.single();
		if (!insertError) return { token: data.token as string };

		// Made in another tab a moment ago: that one's the link
		const { data: existing } = await supabase
			.from('band_calendar_feeds')
			.select('token')
			.eq('band_id', params.id)
			.eq('user_id', session.user.id)
			.maybeSingle();
		if (existing) return { token: existing.token as string };
		return fail(500, { error: 'Could not make a link. Try again.' });
	},

	/** A new link, and the old one stops working */
	resetFeed: async ({ params, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const { error: deleteError } = await supabase
			.from('band_calendar_feeds')
			.delete()
			.eq('band_id', params.id)
			.eq('user_id', session.user.id);
		if (deleteError) return fail(500, { error: 'Could not reset the link. Try again.' });

		const { data, error: insertError } = await supabase
			.from('band_calendar_feeds')
			.insert({ band_id: params.id })
			.select('token')
			.single();
		if (insertError)
			return fail(500, { error: 'The old link is off, but a new one failed. Try again.' });
		return { token: data.token as string };
	}
};
