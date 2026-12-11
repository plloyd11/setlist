import { fail } from '@sveltejs/kit';
import type { SupabaseClient } from '@supabase/supabase-js';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // mirrors the bucket file_size_limit
const MAX_PEAKS = 4000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Longest riff name, as the column allows */
export const RIFF_NAME_MAX = 80;

interface AudioFields {
	storagePath: string;
	fileName: string;
	mimeType: string;
	fileSize: number;
	duration: number | null;
	peaks: number[] | null;
}

/**
 * What every upload to the `tracks` bucket posts about its file, checked: the path
 * is in this band's folder, and the size, length and peaks are sane. A failure is
 * returned as the action's answer.
 */
function readAudioFields(formData: FormData, bandId: string) {
	const storagePath = (formData.get('storage_path') as string) ?? '';
	const fileName = ((formData.get('file_name') as string) ?? '').trim();
	const mimeType = (formData.get('mime_type') as string) ?? '';
	const fileSize = Number(formData.get('file_size_bytes'));
	const durationRaw = formData.get('duration_seconds') as string | null;
	const peaksRaw = formData.get('waveform_peaks') as string | null;

	if (!storagePath.startsWith(`bands/${bandId}/tracks/`)) {
		return fail(400, { error: 'Invalid storage path' });
	}
	if (!fileName) {
		return fail(400, { error: 'File name is required' });
	}
	if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_FILE_SIZE) {
		return fail(400, { error: 'Invalid file size' });
	}

	let duration: number | null = null;
	if (durationRaw) {
		const parsed = Number(durationRaw);
		if (!Number.isFinite(parsed) || parsed <= 0) {
			return fail(400, { error: 'Invalid duration' });
		}
		duration = parsed;
	}

	let peaks: number[] | null = null;
	if (peaksRaw) {
		try {
			const parsed = JSON.parse(peaksRaw);
			if (
				!Array.isArray(parsed) ||
				parsed.length > MAX_PEAKS ||
				parsed.some((p) => typeof p !== 'number' || !Number.isFinite(p))
			) {
				return fail(400, { error: 'Invalid waveform data' });
			}
			peaks = parsed;
		} catch {
			return fail(400, { error: 'Invalid waveform data' });
		}
	}

	return { storagePath, fileName, mimeType, fileSize, duration, peaks } satisfies AudioFields;
}

/**
 * Shared handler for the track upload form actions. The audio file is already
 * in storage (uploaded client-side — Netlify's function body limit rules out
 * proxying 50MB files); this validates the metadata and records the version
 * row via the atomic create_track_version RPC.
 *
 * trackId null = create a new track (title required). Non-null trackId comes
 * from the detail page route param so a forged form can't target another
 * track; the RPC additionally verifies the track belongs to bandId.
 */
export async function processTrackUpload(
	supabase: SupabaseClient,
	request: Request,
	bandId: string,
	trackId: string | null
) {
	const formData = await request.formData();

	const title = ((formData.get('title') as string) ?? '').trim();
	const folderIdRaw = ((formData.get('folder_id') as string) ?? '').trim();

	if (!trackId && !title) {
		return fail(400, { error: 'Title is required' });
	}
	// Only new-track uploads carry a folder; the RPC ignores it for versions.
	const folderId = !trackId && folderIdRaw ? folderIdRaw : null;
	if (folderId && !UUID_RE.test(folderId)) {
		return fail(400, { error: 'Invalid folder' });
	}
	const file = readAudioFields(formData, bandId);
	if ('status' in file) return file;

	const { data, error } = await supabase.rpc('create_track_version', {
		p_band_id: bandId,
		p_track_id: trackId,
		p_title: title || null,
		p_storage_path: file.storagePath,
		p_file_name: file.fileName,
		p_mime_type: file.mimeType,
		p_file_size_bytes: file.fileSize,
		p_duration_seconds: file.duration,
		p_waveform_peaks: file.peaks,
		p_folder_id: folderId
	});

	const row = Array.isArray(data) ? data[0] : data;
	if (error || !row) {
		return fail(500, { error: 'Failed to save track' });
	}

	return { trackId: row.track_id as string, versionNumber: row.version_number as number };
}

/**
 * A riff added to a demo, its audio already in storage like a version's. The demo
 * comes from the route, and RLS checks it's in one of the caller's bands and that
 * the file is in that band's folder, so a forged form can't reach another band.
 */
export async function processRiffUpload(
	supabase: SupabaseClient,
	request: Request,
	bandId: string,
	trackId: string,
	userId: string
) {
	const formData = await request.formData();
	const name = ((formData.get('name') as string) ?? '').trim();
	if (!name) {
		return fail(400, { error: 'Give the riff a name' });
	}
	if (name.length > RIFF_NAME_MAX) {
		return fail(400, { error: `A riff's name can be up to ${RIFF_NAME_MAX} characters` });
	}
	const file = readAudioFields(formData, bandId);
	if ('status' in file) return file;

	const { data, error } = await supabase
		.from('track_riffs')
		.insert({
			track_id: trackId,
			name,
			storage_path: file.storagePath,
			file_name: file.fileName,
			mime_type: file.mimeType,
			file_size_bytes: file.fileSize,
			duration_seconds: file.duration,
			waveform_peaks: file.peaks,
			recorded_by: userId
		})
		.select('id')
		.single();

	if (error || !data) {
		return fail(500, { error: 'Failed to save the riff' });
	}

	return { trackId, riffId: data.id as string };
}
