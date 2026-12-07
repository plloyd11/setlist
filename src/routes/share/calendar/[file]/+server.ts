import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { BandEventKind } from '#lib/types/database.js';
import { eventLabel } from '#lib/utils/calendar.js';
import { buildCalendar, type IcsEntry } from '#lib/utils/ics.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Feed = {
	band: string;
	events: Array<{
		id: string;
		kind: BandEventKind;
		title: string | null;
		starts_on: string;
		start_time: string | null;
		end_time: string | null;
		location: string | null;
		notes: string | null;
		setlist: string | null;
		updated_at: string;
	}>;
	setlists: Array<{
		id: string;
		name: string;
		gig_date: string;
		venue: string | null;
		updated_at: string;
	}>;
};

/**
 * A band's calendar for calendar apps to subscribe to. They can't sign in, so the token
 * is the key: `band_calendar_feed` answers only while its owner is still in the band.
 * Public under /share, like the shared setlist sheet. The `.ics` on the end is for the
 * apps that look at it.
 */
export const GET: RequestHandler = async ({ params, locals: { supabase } }) => {
	const token = params.file.replace(/\.ics$/i, '');
	if (!UUID_RE.test(token)) throw error(404, 'Calendar not found');

	const { data, error: rpcError } = await supabase.rpc('band_calendar_feed', { p_token: token });
	if (rpcError || !data) throw error(404, 'Calendar not found');
	const feed = data as Feed;

	const entries: IcsEntry[] = [
		// "Practice" on its own in someone's personal calendar says nothing of whose
		...feed.events.map((event) => {
			return {
				uid: `${event.id}@setlist`,
				summary: `${eventLabel(event)} · ${feed.band}`,
				date: event.starts_on,
				startTime: event.start_time,
				endTime: event.end_time,
				location: event.location,
				description:
					[event.setlist ? `Setlist: ${event.setlist}` : null, event.notes]
						.filter(Boolean)
						.join('\n\n') || null,
				updatedAt: event.updated_at
			};
		}),
		...feed.setlists.map((set) => ({
			uid: `setlist-${set.id}@setlist`,
			summary: `Gig: ${set.name} · ${feed.band}`,
			date: set.gig_date,
			startTime: null,
			endTime: null,
			location: set.venue,
			description: null,
			updatedAt: set.updated_at
		}))
	];

	return new Response(buildCalendar(feed.band, entries), {
		headers: {
			'content-type': 'text/calendar; charset=utf-8',
			'content-disposition': 'inline; filename="calendar.ics"',
			// Calendar apps poll on their own schedule; a few minutes saves the database
			'cache-control': 'private, max-age=300'
		}
	});
};
