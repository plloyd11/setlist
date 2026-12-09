import { daysUntil } from './gigDate.js';

/** From this close, the gig's songs lead the session; further off, they share it */
export const GIG_FOCUS_DAYS = 14;

export interface GigCandidate<T> {
	song: T;
	/** The musician's own mark: 'needs_work', 'learning', 'solid', or none */
	status: string | null;
	/** The day it was last practiced where the musician is (YYYY-MM-DD), or never */
	lastPracticed: string | null;
}

const STATUS_RANK: Record<string, number> = { needs_work: 0, learning: 1 };
const statusRank = (status: string | null) => (status ? (STATUS_RANK[status] ?? 2) : 2);

/**
 * The gig's songs in the order worth shedding them. Solid ones are left out. What you've
 * marked worst comes first, then what you've left longest, and never practiced counts as
 * longest of all. A song you've already practiced today goes to the back, so a second
 * session moves on. Ties keep the set's order.
 */
export function rankGigSongs<T>(songs: GigCandidate<T>[], today: string): GigCandidate<T>[] {
	const doneToday = (song: GigCandidate<T>) => (song.lastPracticed === today ? 1 : 0);
	return songs
		.filter((song) => song.status !== 'solid')
		.map((song, i) => ({ song, i }))
		.sort(
			(a, b) =>
				doneToday(a.song) - doneToday(b.song) ||
				statusRank(a.song.status) - statusRank(b.song.status) ||
				(a.song.lastPracticed ?? '').localeCompare(b.song.lastPracticed ?? '') ||
				a.i - b.i
		)
		.map(({ song }) => song);
}

/**
 * The order songs are offered to a session, which takes them from the front. Close to the
 * gig its songs lead; further off they take turns with the rest you've flagged, so a
 * session with room for two songs always has one for the gig.
 */
export function orderSongPool<T>(flagged: T[], gig: T[], daysToGig: number): T[] {
	if (daysToGig <= GIG_FOCUS_DAYS) return [...gig, ...flagged];
	const pool: T[] = [];
	for (let i = 0; i < Math.max(flagged.length, gig.length); i++) {
		if (i < flagged.length) pool.push(flagged[i]);
		if (i < gig.length) pool.push(gig[i]);
	}
	return pool;
}

/** Whole days since a day, both written YYYY-MM-DD: 0 is today */
export function daysSince(day: string, today: string): number {
	return daysUntil(today, day);
}

/** "Practiced today", "Practiced 9 days ago", "Not practiced yet" */
export function lastPracticedText(days: number | null): string {
	if (days === null) return 'Not practiced yet';
	if (days <= 0) return 'Practiced today';
	return days === 1 ? 'Practiced yesterday' : `Practiced ${days} days ago`;
}
