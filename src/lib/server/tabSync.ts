import type { TabSyncPoint } from '#lib/types/database.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Mirrors the table's check: more points than any song has bars */
export const MAX_SYNC_POINTS = 2000;
/** Ten hours: past any recording someone would line a tab up with */
const MAX_OFFSET_MS = 10 * 60 * 60 * 1000;
const MAX_BARS = 10_000;

const isInt = (v: unknown, min: number, max: number): v is number =>
	typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/**
 * A sync map as posted from the tab player, checked before it's saved: the ids, and
 * each point's shape. Null when anything's off. An empty list means "clear it".
 */
export function parseTabSync(formData: FormData): {
	songFileId: string;
	songAudioId: string;
	points: TabSyncPoint[];
} | null {
	const songFileId = String(formData.get('song_file_id') ?? '');
	const songAudioId = String(formData.get('song_audio_id') ?? '');
	if (!UUID_RE.test(songFileId) || !UUID_RE.test(songAudioId)) return null;

	let raw: unknown;
	try {
		raw = JSON.parse(String(formData.get('points') ?? ''));
	} catch {
		return null;
	}
	if (!Array.isArray(raw) || raw.length > MAX_SYNC_POINTS) return null;

	const points: TabSyncPoint[] = [];
	for (const item of raw) {
		if (!item || typeof item !== 'object') return null;
		const p = item as Record<string, unknown>;
		if (!isInt(p.barIndex, 0, MAX_BARS) || !isInt(p.barOccurence, 0, 1000)) return null;
		if (typeof p.barPosition !== 'number' || !(p.barPosition >= 0 && p.barPosition < 1))
			return null;
		if (typeof p.millisecondOffset !== 'number' || !Number.isFinite(p.millisecondOffset))
			return null;
		if (p.millisecondOffset < 0 || p.millisecondOffset > MAX_OFFSET_MS) return null;
		points.push({
			barIndex: p.barIndex,
			barPosition: p.barPosition,
			barOccurence: p.barOccurence,
			millisecondOffset: Math.round(p.millisecondOffset)
		});
	}
	return { songFileId, songAudioId, points };
}
