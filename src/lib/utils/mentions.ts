/**
 * Tagging a bandmate in a comment. The body keeps the name as typed ("@numba 1") and
 * the comment's `mentions` column holds who was meant. Names have spaces in them, so
 * nothing here assumes a tag ends at one.
 */

export interface Taggable {
	id: string;
	name: string;
}

/** Longest first, so "Pete" can't claim the front of "Pete Lloyd" */
const longestFirst = <T extends { name: string }>(people: T[]) =>
	[...people].filter((p) => p.name.trim()).sort((a, b) => b.name.length - a.name.length);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where `@name` sits in a body: at the start or after a space, and not run into more letters */
function tagPattern(name: string): RegExp {
	return new RegExp(`(^|[\\s(])@${escape(name)}(?![\\p{L}\\p{N}_])`, 'giu');
}

/**
 * The lookup being typed at the caret: the text after an @ that starts a word, as far
 * as the caret. Null when there isn't one, so an email address is never a lookup.
 */
export function tagLookup(before: string): { start: number; query: string } | null {
	const match = before.match(/(?:^|[\s(])@([^@\n]{0,40})$/);
	if (!match) return null;
	return { start: before.length - match[1].length - 1, query: match[1].toLowerCase() };
}

/** Who a lookup offers: names that start with it, then any that hold it */
export function matchTaggable<T extends Taggable>(people: T[], query: string, limit = 6): T[] {
	const rank = (person: T) => {
		const at = person.name.toLowerCase().indexOf(query);
		return at < 0 ? -1 : at === 0 ? 0 : 1;
	};
	return people
		.filter((person) => rank(person) >= 0)
		.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
		.slice(0, limit);
}

/** A body cut into plain text and tags, in order, for drawing the tags differently */
export function splitTags(
	body: string,
	people: Taggable[]
): { text: string; tagged: string | null }[] {
	// Each name claims its ranges before a shorter one gets to look
	const claimed: { from: number; to: number; id: string }[] = [];
	for (const person of longestFirst(people)) {
		for (const match of body.matchAll(tagPattern(person.name.trim()))) {
			const from = match.index + match[1].length;
			const to = match.index + match[0].length;
			if (!claimed.some((c) => from < c.to && to > c.from)) {
				claimed.push({ from, to, id: person.id });
			}
		}
	}
	claimed.sort((a, b) => a.from - b.from);

	const parts: { text: string; tagged: string | null }[] = [];
	let at = 0;
	for (const claim of claimed) {
		if (claim.from > at) parts.push({ text: body.slice(at, claim.from), tagged: null });
		parts.push({ text: body.slice(claim.from, claim.to), tagged: claim.id });
		at = claim.to;
	}
	if (at < body.length) parts.push({ text: body.slice(at), tagged: null });
	return parts;
}

/** Everyone a body tags, once each */
export function taggedIds(body: string, people: Taggable[]): string[] {
	return [...new Set(splitTags(body, people).flatMap((part) => part.tagged ?? []))];
}

/** "3m", "5h", "2d", then a date: how long ago something happened, kept short for a list */
export function timeAgo(iso: string, now = Date.now()): string {
	const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h`;
	const days = Math.floor(hours / 24);
	if (days < 7) return `${days}d`;
	return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
