import { error, fail, redirect } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { RIFF_NAME_MAX, processRiffUpload, processTrackUpload } from '#lib/server/tracks.js';
import type { TrackRiff } from '#lib/types/database.js';
import { downsamplePeaks } from '#lib/utils/audio.js';

const SIGNED_URL_TTL = 21600; // 6h — outlives any realistic listening session
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** As many as the column takes */
const MAX_MENTIONS = 20;
/** Bars on a card in the riff deck */
const CARD_PEAKS = 48;

export const load: PageServerLoad = async ({
	params,
	url,
	locals: { supabase, safeGetSession }
}) => {
	const { session } = await safeGetSession();
	if (!session) {
		throw error(401, 'Not authenticated');
	}

	const { data: track } = await supabase
		.from('tracks')
		.select('*')
		.eq('id', params.demoId)
		.eq('band_id', params.id)
		.single();

	if (!track) {
		throw error(404, 'Demo not found');
	}

	const [{ data: versionsRaw, error: versionsError }, { data: riffsRaw, error: riffsError }] =
		await Promise.all([
			supabase
				.from('track_versions')
				.select('*, track_comments(count)')
				.eq('track_id', track.id)
				.order('version_number', { ascending: false }),
			// The deck deals them in the order they were added
			supabase
				.from('track_riffs')
				.select('*, track_comments(count)')
				.eq('track_id', track.id)
				.order('created_at')
		]);

	if (versionsError) {
		throw error(500, 'Could not load demo versions. Please try again.');
	}
	if (riffsError) {
		throw error(500, "Could not load this demo's riffs. Please try again.");
	}

	// The count rides in on an embed, and comes off again before the rows go to the page.
	// Versions and riffs share the record: their ids don't overlap.
	const commentCounts: Record<string, number> = {};
	const versions = (versionsRaw ?? []).map(({ track_comments: counted, ...version }) => {
		commentCounts[version.id] = (counted as { count: number }[] | null)?.[0]?.count ?? 0;
		return version;
	});
	const riffs = (riffsRaw ?? []).map(({ track_comments: counted, ...riff }) => {
		commentCounts[riff.id] = (counted as { count: number }[] | null)?.[0]?.count ?? 0;
		return riff as TrackRiff;
	});
	if (versions.length === 0) {
		throw error(404, 'Demo has no versions');
	}

	const requested = Number(url.searchParams.get('version'));
	const selectedVersion = versions.find((v) => v.version_number === requested) ?? versions[0];
	// A riff picked from the deck is what plays and what the feedback is about
	const selectedRiff = riffs.find((riff) => riff.id === url.searchParams.get('riff')) ?? null;
	const playing = selectedRiff ?? selectedVersion;

	const [{ data: signed }, { data: commentsRaw, error: commentsError }, { data: memberRows }] =
		await Promise.all([
			supabase.storage.from('tracks').createSignedUrl(playing.storage_path, SIGNED_URL_TTL),
			supabase
				.from('track_comments')
				.select('*')
				.eq(selectedRiff ? 'riff_id' : 'version_id', playing.id)
				.order('created_at'),
			// Who can be tagged in a comment: the band, which RLS already limits this to
			supabase.from('band_members').select('user_id').eq('band_id', params.id)
		]);

	// A failed query must not masquerade as "No feedback yet" — the band's
	// comments would silently appear deleted
	if (commentsError) {
		throw error(500, 'Could not load feedback. Please try again.');
	}

	const comments = commentsRaw ?? [];

	// Reactions ride beside the comments. If they can't be read the comments still show.
	const { data: reactions } = comments.length
		? await supabase
				.from('track_comment_reactions')
				.select('comment_id, user_id, emoji')
				.in(
					'comment_id',
					comments.map((c) => c.id)
				)
				.order('created_at')
		: { data: [] };

	// Profiles can't be embedded (FKs point at auth.users) — two-step fetch
	const userIds = [
		...new Set(
			[
				track.created_by,
				...versions.map((v) => v.uploaded_by),
				...riffs.map((r) => r.recorded_by),
				...comments.map((c) => c.author_id),
				...(memberRows ?? []).map((m) => m.user_id)
			].filter((id): id is string => !!id)
		)
	];
	const { data: profiles } = userIds.length
		? await supabase.from('profiles').select('id, display_name, logo_url').in('id', userIds)
		: { data: [] };

	return {
		track,
		// Peaks are only rendered for what's playing: drop the rest to keep the
		// payload small. The deck's cards get a few bars each.
		versions: versions.map((v) => (v.id === playing.id ? v : { ...v, waveform_peaks: null })),
		selectedVersion: selectedRiff ? { ...selectedVersion, waveform_peaks: null } : selectedVersion,
		riffs: riffs.map((r) => ({
			...r,
			waveform_peaks: downsamplePeaks(r.waveform_peaks, CARD_PEAKS)
		})),
		selectedRiff,
		demoCardPeaks: downsamplePeaks(selectedVersion.waveform_peaks, CARD_PEAKS),
		// Comments belong to a version, so the list of versions says where the talk is
		commentCounts,
		signedUrl: signed?.signedUrl ?? null,
		comments,
		reactions: (reactions ?? []) as { comment_id: string; user_id: string; emoji: string }[],
		profiles: Object.fromEntries((profiles ?? []).map((p) => [p.id, p])),
		memberIds: (memberRows ?? []).map((m) => m.user_id as string),
		currentUserId: session.user.id
	};
};

export const actions: Actions = {
	uploadVersion: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}
		return processTrackUpload(supabase, request, params.id, params.demoId);
	},

	addRiff: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}
		return processRiffUpload(supabase, request, params.id, params.demoId, session.user.id);
	},

	renameRiff: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}
		const formData = await request.formData();
		const riffId = (formData.get('riff_id') as string) ?? '';
		const name = ((formData.get('name') as string) ?? '').trim();
		if (!UUID_RE.test(riffId)) {
			return fail(400, { error: 'Riff ID is required' });
		}
		if (!name || name.length > RIFF_NAME_MAX) {
			return fail(400, { error: `A riff's name is 1 to ${RIFF_NAME_MAX} characters` });
		}
		// RLS: the riff's player while they're in the band, or the band owner
		const { data: renamed, error: renameError } = await supabase
			.from('track_riffs')
			.update({ name })
			.eq('id', riffId)
			.eq('track_id', params.demoId)
			.select('id');
		if (renameError || !renamed?.length) {
			return fail(renameError ? 500 : 403, { error: 'Failed to rename the riff' });
		}
		return { renamed: true };
	},

	deleteRiff: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}
		const formData = await request.formData();
		const riffId = (formData.get('riff_id') as string) ?? '';
		if (!UUID_RE.test(riffId)) {
			return fail(400, { error: 'Riff ID is required' });
		}
		// RLS: the riff's player while they're in the band, or the band owner
		const { data: removed, error: removeError } = await supabase
			.from('track_riffs')
			.delete()
			.eq('id', riffId)
			.eq('track_id', params.demoId)
			.select('storage_path');
		if (removeError || !removed?.length) {
			return fail(removeError ? 500 : 403, { error: 'Failed to remove the riff' });
		}
		// Best effort, as with a demo: the row is gone, so a failure only orphans the file
		const { error: storageError } = await supabase.storage
			.from('tracks')
			.remove(removed.map((row) => row.storage_path as string));
		if (storageError) {
			console.warn(`Failed to remove riff audio for ${riffId}:`, storageError.message);
		}
		return { removed: true };
	},

	deleteTrack: async ({ params, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		// Collect storage paths before the version and riff rows cascade away
		const [{ data: versions }, { data: riffs }] = await Promise.all([
			supabase.from('track_versions').select('storage_path').eq('track_id', params.demoId),
			supabase.from('track_riffs').select('storage_path').eq('track_id', params.demoId)
		]);

		// RLS restricts deletion to the track creator or band owner;
		// .select() reports an RLS-filtered no-op as a failure
		const { data: deletedRows, error: deleteError } = await supabase
			.from('tracks')
			.delete()
			.eq('id', params.demoId)
			.eq('band_id', params.id)
			.select('id, folder_id');

		if (deleteError || !deletedRows?.length) {
			return fail(deleteError ? 500 : 403, { error: 'Failed to delete demo' });
		}

		const folderId = deletedRows[0].folder_id;

		// Best-effort audio cleanup — DB rows are already gone, so a failure
		// here only leaves orphaned storage objects (accepted tradeoff)
		const paths = [...(versions ?? []), ...(riffs ?? [])].map((v) => v.storage_path as string);
		if (paths.length) {
			const { error: storageError } = await supabase.storage.from('tracks').remove(paths);
			if (storageError) {
				console.warn(`Failed to remove track audio for ${params.demoId}:`, storageError.message);
			}
		}

		// Land back in the folder the demo lived in, not at the root
		throw redirect(303, `/bands/${params.id}/demos${folderId ? `?folder=${folderId}` : ''}`);
	},

	addComment: async ({ params, request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const formData = await request.formData();
		const body = ((formData.get('body') as string) ?? '').trim();
		const versionId = ((formData.get('version_id') as string) || null) as string | null;
		const riffId = ((formData.get('riff_id') as string) || null) as string | null;
		const parentId = ((formData.get('parent_id') as string) || null) as string | null;
		const timestampRaw = (formData.get('timestamp_seconds') as string) || null;
		// Who the comment tags. Only band members count: the notification trigger drops
		// anyone else, so there's nothing to check here beyond the shape.
		const mentions = [
			...new Set(
				formData
					.getAll('mentions')
					.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id))
			)
		].slice(0, MAX_MENTIONS);

		if (!body) {
			return fail(400, { error: 'Comment cannot be empty' });
		}
		// On a version or on a riff, never both
		if (!versionId === !riffId) {
			return fail(400, { error: 'Version ID is required' });
		}

		// Scope the version or riff to this route's track
		const { data: version } = await supabase
			.from(riffId ? 'track_riffs' : 'track_versions')
			.select('id, duration_seconds')
			.eq('id', (riffId ?? versionId) as string)
			.eq('track_id', params.demoId)
			.single();

		if (!version) {
			return fail(404, { error: riffId ? 'Riff not found' : 'Version not found' });
		}

		let timestamp: number | null = null;
		if (timestampRaw) {
			const parsed = Number(timestampRaw);
			if (!Number.isFinite(parsed) || parsed < 0) {
				return fail(400, { error: 'Invalid timestamp' });
			}
			if (version.duration_seconds != null && parsed > version.duration_seconds) {
				return fail(400, { error: 'Timestamp is beyond the end of the demo' });
			}
			timestamp = parsed;
		}

		if (parentId) {
			const { data: parent } = await supabase
				.from('track_comments')
				.select('id, parent_id, version_id, riff_id')
				.eq('id', parentId)
				.single();

			const sameThread = riffId ? parent?.riff_id === riffId : parent?.version_id === versionId;
			if (!parent || !sameThread) {
				return fail(400, { error: 'Invalid parent comment' });
			}
			// One-level threading: replies to replies are not allowed, and
			// replies inherit context from their parent instead of a timestamp
			if (parent.parent_id) {
				return fail(400, { error: 'Replies cannot be nested further' });
			}
			timestamp = null;
		}

		const { error: insertError } = await supabase.from('track_comments').insert({
			...(riffId ? { riff_id: riffId } : { version_id: versionId }),
			parent_id: parentId,
			author_id: session.user.id,
			body,
			timestamp_seconds: timestamp,
			// Left out when nobody's tagged, so a plain comment never depends on the column
			...(mentions.length > 0 ? { mentions } : {})
		});

		if (insertError) {
			return fail(500, { error: 'Failed to post comment' });
		}

		return { commented: true };
	},

	deleteComment: async ({ request, locals: { supabase, safeGetSession } }) => {
		const { session } = await safeGetSession();
		if (!session) {
			return fail(401, { error: 'Not authenticated' });
		}

		const formData = await request.formData();
		const commentId = formData.get('comment_id') as string;
		if (!commentId) {
			return fail(400, { error: 'Comment ID is required' });
		}

		// RLS restricts deletion to the comment author or band owner
		const { data: deletedRows, error: deleteError } = await supabase
			.from('track_comments')
			.delete()
			.eq('id', commentId)
			.select('id');

		if (deleteError || !deletedRows?.length) {
			return fail(deleteError ? 500 : 403, { error: 'Failed to delete comment' });
		}

		return { deleted: true };
	}
};
