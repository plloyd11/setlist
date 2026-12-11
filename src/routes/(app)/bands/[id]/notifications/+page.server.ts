import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type {
	CommentNotificationKind,
	EventNotificationDetail,
	EventNotificationKind
} from '#lib/types/database.js';
import { calendarHref } from '#lib/utils/calendar.js';

/** A band's worth of recent news. Older than this has scrolled out of anyone's interest. */
const SHOWN = 100;

const EVENT_KINDS: readonly string[] = ['event_added', 'event_moved', 'event_cancelled'];

type Actor = { id: string; display_name: string | null; logo_url: string | null } | null;

interface Base {
	id: string;
	unread: boolean;
	createdAt: string;
	actor: Actor;
	href: string;
}

interface CommentItem extends Base {
	type: 'comment';
	kind: CommentNotificationKind;
	demoTitle: string;
	body: string;
	timestampSeconds: number | null;
}

interface EventItem extends Base {
	type: 'event';
	kind: EventNotificationKind;
	detail: EventNotificationDetail;
}

interface RiffItem extends Base {
	type: 'riff';
	demoTitle: string;
	riffName: string;
}

export const load: PageServerLoad = async ({ params, locals: { supabase, safeGetSession } }) => {
	const { session } = await safeGetSession();
	if (!session) throw error(401, 'Not authenticated');

	// RLS keeps this to the caller's own rows, and only while they're in the band
	const { data: rows, error: loadError } = await supabase
		.from('notifications')
		.select(
			'id, kind, read_at, created_at, actor_id, track_id, comment_id, riff_id, detail, tracks(title), track_riffs(name), track_comments(body, timestamp_seconds, riff_id, track_versions(version_number))'
		)
		.eq('band_id', params.id)
		.eq('user_id', session.user.id)
		.order('created_at', { ascending: false })
		.limit(SHOWN);
	if (loadError) throw error(500, 'Could not load your notifications. Please try again.');

	// Profiles can't be embedded (FKs point at auth.users): two-step fetch
	const actorIds = [...new Set((rows ?? []).map((row) => row.actor_id).filter(Boolean))];
	const { data: profiles } = actorIds.length
		? await supabase.from('profiles').select('id, display_name, logo_url').in('id', actorIds)
		: { data: [] };
	const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

	// supabase-js types the many-to-one joins as arrays; at runtime they're objects
	type Joined = {
		tracks: { title: string } | null;
		track_riffs: { name: string } | null;
		track_comments: {
			body: string;
			timestamp_seconds: number | null;
			riff_id: string | null;
			track_versions: { version_number: number } | null;
		} | null;
	};

	const notifications = (rows ?? []).flatMap<CommentItem | EventItem | RiffItem>((row) => {
		const base = {
			id: row.id as string,
			unread: row.read_at === null,
			createdAt: row.created_at as string,
			actor: row.actor_id ? (profileMap.get(row.actor_id) ?? null) : null
		};

		// The calendar's news carries its own snapshot, so a called-off gig still reads right
		if (EVENT_KINDS.includes(row.kind)) {
			const detail = row.detail as EventNotificationDetail | null;
			if (!detail) return [];
			return [
				{
					...base,
					type: 'event' as const,
					kind: row.kind as EventNotificationKind,
					detail,
					href: calendarHref(params.id, { on: detail.starts_on })
				}
			];
		}

		const { tracks: track, track_riffs: riff, track_comments: comment } = row as unknown as Joined;

		// A riff added to a demo: its name as it is now, or as it was added
		if (row.kind === 'riff_added') {
			if (!track || !row.riff_id) return [];
			return [
				{
					...base,
					type: 'riff' as const,
					demoTitle: track.title,
					riffName: riff?.name ?? (row.detail as { name?: string } | null)?.name ?? 'A riff',
					href: `/bands/${params.id}/demos/${row.track_id}?riff=${row.riff_id}`
				}
			];
		}

		// Both go with the row when they're deleted, so this is only a race
		if (!track || !comment || !row.comment_id) return [];
		return [
			{
				...base,
				type: 'comment' as const,
				kind: row.kind as CommentNotificationKind,
				demoTitle: track.title,
				body: comment.body,
				timestampSeconds: comment.timestamp_seconds,
				href: `/bands/${params.id}/demos/${row.track_id}?${new URLSearchParams({
					...(comment.riff_id
						? { riff: comment.riff_id }
						: comment.track_versions
							? { version: String(comment.track_versions.version_number) }
							: {}),
					comment: row.comment_id
				})}`
			}
		];
	});

	return { notifications };
};

export const actions: Actions = {
	/** Everything waiting in this band, read in one go */
	markAllRead: async ({ params, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) return fail(401, { error: 'Not authenticated' });

		const { error: updateError } = await supabase
			.from('notifications')
			.update({ read_at: new Date().toISOString() })
			.eq('band_id', params.id)
			.eq('user_id', session.user.id)
			.is('read_at', null);
		if (updateError) return fail(500, { error: 'Could not mark those read. Try again.' });
		return { marked: true };
	}
};
