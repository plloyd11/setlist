/**
 * Emoji reactions on demo comments. A row is one person's one emoji on one comment
 * (`track_comment_reactions`), so reacting is an insert and taking it back is a delete.
 * The table takes any emoji; what's below is only what the picker offers.
 */

export interface ReactionRow {
	comment_id: string;
	user_id: string;
	emoji: string;
}

/** One emoji on one comment, as a chip shows it */
export interface ReactionSummary {
	emoji: string;
	count: number;
	/** Whether the person looking is one of them */
	mine: boolean;
	names: string[];
	/** Who reacted, in the order they did, for the photos beside the emoji */
	people: ReactionPerson[];
}

export interface ReactionPerson {
	id: string;
	name: string;
	logoUrl: string | null;
}

/** The ones a band reaches for, a tap away */
export const QUICK_REACTIONS = ['👍', '❤️', '🔥', '😂', '🤘', '💯'];

/** The rest of the picker, in rows that read as feeling, then music, then verdicts */
// prettier-ignore
export const MORE_REACTIONS = [
	'🙌', '👏', '😍', '😎', '🤯', '🥹', '😅', '🤔',
	'😬', '😢', '😡', '💀', '👀', '🙏', '💪', '🫡',
	'🎸', '🥁', '🎤', '🎹', '🎶', '🎧', '📻', '🔊',
	'⚡', '✨', '🎉', '🏆', '🚀', '🐐', '🍻', '🫶',
	'👌', '🤝', '✅', '❌', '👎', '🤷', '😴', '💩'
];

/** A comment's reactions, grouped by emoji in the order each first appeared */
export function summarizeReactions(
	rows: ReactionRow[],
	commentId: string,
	currentUserId: string | null,
	personOf: (userId: string) => { name: string; logoUrl: string | null }
): ReactionSummary[] {
	const byEmoji = new Map<string, ReactionSummary>();
	for (const row of rows) {
		if (row.comment_id !== commentId) continue;
		const summary = byEmoji.get(row.emoji) ?? {
			emoji: row.emoji,
			count: 0,
			mine: false,
			names: [],
			people: []
		};
		const person = personOf(row.user_id);
		summary.count += 1;
		summary.mine ||= row.user_id === currentUserId;
		summary.names.push(row.user_id === currentUserId ? 'You' : person.name);
		summary.people.push({ id: row.user_id, ...person });
		byEmoji.set(row.emoji, summary);
	}
	return [...byEmoji.values()];
}

/** The rows as they'd stand after one person flips one emoji on one comment */
export function flipReaction(rows: ReactionRow[], flip: ReactionRow): ReactionRow[] {
	const same = (row: ReactionRow) =>
		row.comment_id === flip.comment_id && row.user_id === flip.user_id && row.emoji === flip.emoji;
	return rows.some(same) ? rows.filter((row) => !same(row)) : [...rows, flip];
}
