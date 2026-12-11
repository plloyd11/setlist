import type { PageServerLoad } from './$types';
import type { CalendarItem } from '#lib/components/dashboard/shared.js';
import type { Setlist } from '#lib/types/database.js';
import { calendarHref, eventLabel } from '#lib/utils/calendar.js';
import { TIME_ZONE_COOKIE, isTimeZone, todayInZone } from '#lib/utils/gigDate.js';
import { summarizeSetlistRows } from '#lib/utils/setlistTiming.js';

/** What's next on the calendar, under the board */
const MAX_COMING_UP = 3;

interface BandTrack {
	id: string;
	band_id: string;
	title: string;
	description: string | null;
	updated_at: string;
	versionCount: number;
	commentCount: number;
	latestVersion: {
		version_number: number;
		duration_seconds: number | null;
		created_at: string;
	} | null;
	uploaderProfile: { id: string; display_name: string | null; logo_url: string | null } | null;
}

export const load: PageServerLoad = async ({ params, cookies, locals: { supabase } }) => {
	// Gig dates mean the day where the band is, not where this server runs (UTC)
	const zoneCookie = cookies.get(TIME_ZONE_COOKIE);
	const timeZone = isTimeZone(zoneCookie) ? zoneCookie : null;
	const today = todayInZone(timeZone);

	// The queries are independent: run them concurrently
	const [setlistsRes, membersRes, bandSongsRes, tracksRes, eventsRes] = await Promise.all([
		supabase
			.from('setlists')
			.select('*')
			.eq('band_id', params.id)
			.order('updated_at', { ascending: false }),
		supabase
			.from('band_members')
			.select('*', { count: 'exact', head: true })
			.eq('band_id', params.id),
		supabase.from('band_songs').select('songs(duration_seconds)').eq('band_id', params.id),
		supabase
			.from('tracks')
			.select(
				'id, band_id, title, description, updated_at, track_versions(version_number, duration_seconds, uploaded_by, created_at, track_comments(count)), track_riffs(id, track_comments(count))'
			)
			.eq('band_id', params.id)
			.order('updated_at', { ascending: false })
			.limit(3),
		supabase
			.from('band_events')
			.select('id, band_id, kind, title, starts_on, start_time, location')
			.eq('band_id', params.id)
			.gte('starts_on', today)
			.order('starts_on')
			.order('start_time', { nullsFirst: true })
			.limit(MAX_COMING_UP)
	]);

	const setlists = (setlistsRes.data ?? []) as Setlist[];

	// The board: nearest upcoming gig, else the most recently updated setlist
	// Gig dates sort as plain YYYY-MM-DD strings
	const upcoming = setlists
		.filter((s) => s.gig_date && s.gig_date >= today)
		.sort((a, b) => a.gig_date!.localeCompare(b.gig_date!));
	const hero = upcoming[0] ?? setlists[0] ?? null;
	const recent = setlists.filter((s) => s.id !== hero?.id).slice(0, 4);

	const trackRows = (tracksRes.data ?? []).map((t) => {
		const versions = [...(t.track_versions ?? [])].sort(
			(a, b) => b.version_number - a.version_number
		);
		const latest = versions[0] ?? null;
		return {
			id: t.id,
			band_id: t.band_id,
			title: t.title,
			description: t.description,
			updated_at: t.updated_at,
			versionCount: versions.length,
			riffCount: t.track_riffs?.length ?? 0,
			// Comments hang off a version or a riff, so a demo's count is all of theirs together
			commentCount: [...versions, ...(t.track_riffs ?? [])].reduce(
				(sum, each) => sum + (each.track_comments[0]?.count ?? 0),
				0
			),
			latestVersion: latest
		};
	});

	// Profiles can't be embedded (FKs point at auth.users) — two-step fetch
	const uploaderIds = [
		...new Set(
			trackRows.map((t) => t.latestVersion?.uploaded_by).filter((id): id is string => !!id)
		)
	];

	// One query covers song counts + durations for every displayed setlist
	const shown = [hero, ...recent].filter((s): s is Setlist => !!s);
	const ids = shown.map((s) => s.id);
	const [setlistSongsRes, profilesRes] = await Promise.all([
		ids.length > 0
			? supabase
					.from('setlist_songs')
					.select('setlist_id, gap_seconds, songs(duration_seconds)')
					.in('setlist_id', ids)
					.order('position')
			: Promise.resolve({ data: [] }),
		uploaderIds.length > 0
			? supabase.from('profiles').select('id, display_name, logo_url').in('id', uploaderIds)
			: Promise.resolve({ data: [] })
	]);

	const stats = summarizeSetlistRows(setlistSongsRes.data ?? [], shown);
	const withTotals = (s: Setlist) => ({ ...s, ...stats[s.id] });

	const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
	const tracks: BandTrack[] = trackRows.map((t) => ({
		...t,
		uploaderProfile: t.latestVersion?.uploaded_by
			? (profileMap.get(t.latestVersion.uploaded_by) ?? null)
			: null
	}));

	const bandSongs = bandSongsRes.data ?? [];
	const librarySeconds = bandSongs.reduce((sum, row) => {
		const song = row.songs as unknown as { duration_seconds: number } | null;
		return sum + (song?.duration_seconds ?? 0);
	}, 0);

	const comingUp: CalendarItem[] = (eventsRes.data ?? []).map((event) => ({
		id: event.id,
		href: calendarHref(params.id, { on: event.starts_on }),
		kind: event.kind,
		label: eventLabel(event),
		date: event.starts_on,
		time: event.start_time,
		// "Gig at The Crown" already says where
		location: event.kind === 'gig' && !event.title ? null : event.location,
		bandName: null
	}));

	return {
		today,
		timeZone,
		comingUp,
		hero: hero ? withTotals(hero) : null,
		heroIsUpcoming: !!upcoming[0],
		recent: recent.map(withTotals),
		memberCount: membersRes.count ?? 0,
		songCount: bandSongs.length,
		librarySeconds,
		tracks
	};
};
