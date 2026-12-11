/**
 * Free play: practice away from the screen, such as an amp in the room. Its timer is a
 * start time, not a count of ticks, so it keeps going with the phone locked or the tab
 * closed. The practice clock can't do that: it only counts while its screen is in view.
 */

const STORE_PREFIX = 'practice:free-play:v1:';
/** A day: the most the server takes for one item */
export const MAX_FREE_MINUTES = 1440;
export const MAX_FREE_LABEL = 200;
export const DEFAULT_FREE_LABEL = 'Free play';
/** Free play marked as writing, when it hasn't been given a name of its own */
export const WRITING_LABEL = 'Songwriting';

export interface FreeTimer {
	/** The session and item this becomes, fixed at the start so a retried save can't double up */
	sessionId: string;
	itemId: string;
	/** ms since the epoch */
	startedAt: number;
	/** Null while it runs */
	stoppedAt: number | null;
}

export function newFreeTimer(now: number): FreeTimer {
	return {
		sessionId: crypto.randomUUID(),
		itemId: crypto.randomUUID(),
		startedAt: now,
		stoppedAt: null
	};
}

/** Where a musician's timer is kept, which is also how another tab's change is recognised */
export function freeTimerKey(userId: string): string {
	return STORE_PREFIX + userId;
}

export function loadFreeTimer(userId: string): FreeTimer | null {
	try {
		const raw = JSON.parse(localStorage.getItem(freeTimerKey(userId)) ?? 'null');
		if (
			raw &&
			typeof raw.sessionId === 'string' &&
			typeof raw.itemId === 'string' &&
			Number.isFinite(raw.startedAt) &&
			(raw.stoppedAt === null || Number.isFinite(raw.stoppedAt))
		) {
			return raw as FreeTimer;
		}
	} catch {
		// Blocked or corrupt storage: no timer to pick up
	}
	return null;
}

export function saveFreeTimer(userId: string, timer: FreeTimer | null) {
	try {
		if (timer) localStorage.setItem(freeTimerKey(userId), JSON.stringify(timer));
		else localStorage.removeItem(freeTimerKey(userId));
	} catch {
		// Blocked storage: the timer still runs until this page goes
	}
}

/** Seconds on a timer, running or stopped. A clock set back mid-run reads as nothing. */
export function freeSeconds(timer: FreeTimer, now: number): number {
	return Math.max(0, Math.floor(((timer.stoppedAt ?? now) - timer.startedAt) / 1000));
}

/** A timer's reading. Free play runs long, so past an hour it turns to h:mm:ss. */
export function freeReading(total: number): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** What a stopped timer offers to log: whole minutes, and at least the one that counts */
export function minutesToOffer(seconds: number): number {
	return Math.min(MAX_FREE_MINUTES, Math.max(1, Math.round(seconds / 60)));
}

/** A date as the field holds it, on this machine's calendar */
export function dayKey(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * When time added by hand started. Today, it's that long ago, but still today: the log
 * files a session under the day it started. An earlier day gets its midday, which is
 * that day in every zone the musician is likely to open the log from.
 */
export function startOfAddedTime(day: string, seconds: number, now: number): number | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
	const today = dayKey(new Date(now));
	if (day > today) return null;
	if (day === today) {
		const midnight = new Date(now);
		midnight.setHours(0, 0, 0, 0);
		return Math.max(midnight.getTime(), now - seconds * 1000);
	}
	const midday = new Date(`${day}T12:00:00`).getTime();
	return Number.isFinite(midday) ? midday : null;
}

/** What a stretch of time is logged as. Writing may still name the song being written. */
export type FreeKind = 'song' | 'exercise' | 'skill' | 'songwriting';

/**
 * Log one stretch of free play. It goes in like any practice: a session with one item,
 * under ids the caller holds on to, so sending it twice is the same as once. Linked, it
 * counts toward that song or technique. With nothing to link to, it logs under its label
 * alone, as a demo does. `kind` says what it was when that isn't the link's kind:
 * songwriting, or a warm-up or technique added by hand with no link.
 */
export async function logFreePlay(entry: {
	sessionId: string;
	itemId: string;
	label: string;
	link: { kind: 'song' | 'skill'; id: string } | null;
	seconds: number;
	startedAt: number;
	kind?: FreeKind;
}): Promise<boolean> {
	const lastActive = Math.min(Date.now(), entry.startedAt + entry.seconds * 1000);
	try {
		const response = await fetch('/practice/session', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				session: {
					id: entry.sessionId,
					started_at: new Date(entry.startedAt).toISOString(),
					last_active_at: new Date(Math.max(entry.startedAt, lastActive)).toISOString()
				},
				items: [
					{
						id: entry.itemId,
						kind: entry.kind ?? entry.link?.kind ?? 'song',
						ref_id: entry.link?.id ?? null,
						label: entry.label,
						practice_seconds: entry.seconds,
						run_seconds: null,
						run_source: null,
						length_before_apply: null,
						note: null
					}
				]
			})
		});
		// Only a real JSON success counts: an expired login redirects to a page that's "ok" too
		return response.ok && (await response.json()).saved === true;
	} catch {
		return false;
	}
}

/** A song or technique a stretch of free play is logged against */
export interface FreeLink {
	kind: 'song' | 'skill';
	id: string;
	title: string;
}

/**
 * What's being looked up in the name field: the text after an @ that starts a word, as
 * far as the end. Null when there's no @ to answer, so an email address stays a name.
 */
export function mentionQuery(text: string): string | null {
	const match = text.match(/(?:^|\s)@([^@]*)$/);
	return match ? match[1].trim().toLowerCase() : null;
}

/** The songs and techniques a lookup offers: titles that start with it, then any that hold it */
export function matchLinks(links: FreeLink[], query: string, limit = 8): FreeLink[] {
	const rank = (link: FreeLink) => {
		const at = link.title.toLowerCase().indexOf(query);
		return at < 0 ? -1 : at === 0 ? 0 : 1;
	};
	return links
		.filter((link) => rank(link) >= 0)
		.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
		.slice(0, limit);
}
