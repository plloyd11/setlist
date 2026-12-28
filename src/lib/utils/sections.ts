import {
	MAX_NOTE_LENGTH,
	MAX_SECTIONS,
	MIN_LOOP_SECONDS,
	fitLoop,
	type LoopRange,
	type SavedSection
} from './practicePrefs.js';

// A song's section map. Sections are saved ranges with a name. Marking makes them
// tile, like an arranger track. A saved loop either goes in among them, with its
// neighbours giving way (the pre-chorus you missed), or lies over them (the tricky
// bar inside the verse), and the lane stacks those in a second row.

/** How close two times are before they count as the same point */
const SAME = 0.05;
/** The lane never grows past this many rows; anything deeper shares the last */
const MAX_ROWS = 3;

export interface LaidSection extends SavedSection {
	row: number;
}

/** One draggable edge in the lane. A shared edge moves both of its sections. */
export interface Boundary {
	time: number;
	row: number;
	endOf: string | null;
	startOf: string | null;
	/** How far it can go, worked out against its row's neighbours */
	min: number;
	max: number;
}

export type MarkResult =
	{ ok: true; sections: SavedSection[] } | { ok: false; reason: 'limit' | 'edge' };

/**
 * How a range would sit in the map. `clear`: nothing is in its way. `beside`: it runs
 * into a section's edge, so it belongs between two. `within`: it's well inside one,
 * so it's more likely a part of it.
 */
export type SectionFit = 'clear' | 'beside' | 'within';

/** Time order. On a tie the longer one leads, so the song's structure keeps the top row. */
export function sortSections(sections: SavedSection[]): SavedSection[] {
	return [...sections].sort((a, b) => a.start - b.start || b.end - a.end);
}

/** A name nobody chose */
const UNNAMED = /^section \d+$/i;
const NEW_LABEL = 'Section 0';

/**
 * Time order, with the sections nobody has named numbered by their place. The number
 * is also a section's key (1 to 9), so one added in the middle can't leave the list
 * reading 1, 4, 2.
 */
export function tidySections(sections: SavedSection[]): SavedSection[] {
	return sortSections(sections).map((section, i) => {
		const label = `Section ${i + 1}`;
		return UNNAMED.test(section.label) && section.label !== label ? { ...section, label } : section;
	});
}

export function sameRange(a: LoopRange, b: LoopRange): boolean {
	return Math.abs(a.start - b.start) < SAME && Math.abs(a.end - b.end) < SAME;
}

/**
 * The sections as this mix can show them: mixes of a song differ in length, so
 * one that starts past the end is left out and one that overruns is trimmed.
 */
export function fitSections(sections: SavedSection[], duration: number): SavedSection[] {
	if (!duration) return [];
	const fitted: SavedSection[] = [];
	for (const section of sections) {
		const range = fitLoop(section, duration);
		if (range) fitted.push({ ...section, ...range });
	}
	return fitted;
}

/** Give each section a row: the first one where nothing is in its way. */
export function layoutRows(sections: SavedSection[]): LaidSection[] {
	const rowEnds: number[] = [];
	return sortSections(sections).map((section) => {
		let row = rowEnds.findIndex((end) => end <= section.start + SAME);
		if (row === -1) row = rowEnds.length < MAX_ROWS ? rowEnds.length : MAX_ROWS - 1;
		rowEnds[row] = Math.max(rowEnds[row] ?? 0, section.end);
		return { ...section, row };
	});
}

/** The edges of a laid-out lane, with touching neighbours sharing one. */
export function boundaries(laid: LaidSection[], duration: number): Boundary[] {
	const result: Boundary[] = [];
	const rows = Math.max(0, ...laid.map((s) => s.row + 1));
	for (let row = 0; row < rows; row++) {
		const inRow = laid.filter((s) => s.row === row);
		inRow.forEach((section, i) => {
			const before = inRow[i - 1];
			const after = inRow[i + 1];
			const touchesBefore = before && Math.abs(before.end - section.start) < SAME;
			const touchesAfter = after && Math.abs(after.start - section.end) < SAME;
			if (!touchesBefore) {
				result.push({
					time: section.start,
					row,
					endOf: null,
					startOf: section.id,
					min: before ? Math.min(before.end, section.start) : 0,
					max: section.end - MIN_LOOP_SECONDS
				});
			}
			result.push({
				time: section.end,
				row,
				endOf: section.id,
				startOf: touchesAfter ? after.id : null,
				min: section.start + MIN_LOOP_SECONDS,
				max: touchesAfter
					? after.end - MIN_LOOP_SECONDS
					: after
						? Math.max(after.start, section.end)
						: duration
			});
		});
	}
	return result;
}

/** Move an edge, taking a neighbour that shares it along. */
export function moveBoundary(
	sections: SavedSection[],
	boundary: Pick<Boundary, 'endOf' | 'startOf' | 'min' | 'max'>,
	time: number
): SavedSection[] {
	if (boundary.max < boundary.min) return sections;
	const t = hundredths(Math.min(boundary.max, Math.max(boundary.min, time)));
	return tidySections(
		sections.map((section) => {
			if (section.id === boundary.endOf) return { ...section, end: t };
			if (section.id === boundary.startOf) return { ...section, start: t };
			return section;
		})
	);
}

/** The section the playhead is in. Where they overlap, the one that started last. */
export function sectionAt(sections: SavedSection[], time: number): SavedSection | null {
	let found: SavedSection | null = null;
	for (const section of sections) {
		if (time < section.start || time >= section.end) continue;
		if (!found || section.start >= found.start) found = section;
	}
	return found;
}

function addSection(sections: SavedSection[], range: LoopRange, label = NEW_LABEL): SavedSection[] {
	return [...sections, { id: crypto.randomUUID(), label, start: range.start, end: range.end }];
}

const hundredths = (seconds: number) => Math.round(seconds * 100) / 100;

/**
 * Drop a boundary at the playhead. Inside a section it splits it, and the first
 * half keeps the name. In open space, the space on either side becomes a section,
 * so marking each change from the top maps the whole song, intro included.
 */
export function markAt(sections: SavedSection[], time: number, duration: number): MarkResult {
	if (sections.length >= MAX_SECTIONS) return { ok: false, reason: 'limit' };
	const t = hundredths(time);

	const inside = sectionAt(sections, t);
	if (inside) {
		if (t - inside.start < MIN_LOOP_SECONDS || inside.end - t < MIN_LOOP_SECONDS) {
			return { ok: false, reason: 'edge' };
		}
		const split = sections.map((s) => (s.id === inside.id ? { ...s, end: t } : s));
		return { ok: true, sections: tidySections(addSection(split, { start: t, end: inside.end })) };
	}

	const spaceStart = Math.max(0, ...sections.filter((s) => s.end <= t).map((s) => s.end));
	const spaceEnd = Math.min(duration, ...sections.filter((s) => s.start >= t).map((s) => s.start));
	let pieces: LoopRange[] = [
		{ start: spaceStart, end: t },
		{ start: t, end: spaceEnd }
	].filter((piece) => piece.end - piece.start >= MIN_LOOP_SECONDS);
	if (pieces.length === 0) return { ok: false, reason: 'edge' };
	// One slot left: keep the part that starts here
	if (sections.length + pieces.length > MAX_SECTIONS) pieces = pieces.slice(-1);

	let next = sections;
	for (const piece of pieces) next = addSection(next, piece);
	return { ok: true, sections: tidySections(next) };
}

/** The stretches no section covers: what's left when one is deleted or trimmed */
export function gaps(sections: SavedSection[], duration: number): LoopRange[] {
	const found: LoopRange[] = [];
	let covered = 0;
	for (const section of sortSections(sections)) {
		if (section.start - covered >= MIN_LOOP_SECONDS) {
			found.push({ start: covered, end: section.start });
		}
		covered = Math.max(covered, section.end);
	}
	if (duration - covered >= MIN_LOOP_SECONDS) found.push({ start: covered, end: duration });
	return found;
}

/** Add a section over a range as it is, whatever is under it */
export function layOver(sections: SavedSection[], range: LoopRange, label?: string): MarkResult {
	if (sections.length >= MAX_SECTIONS) return { ok: false, reason: 'limit' };
	return { ok: true, sections: tidySections(addSection(sections, range, label)) };
}

/** The sections that make up the song, without the ones lying inside another */
function structure(sections: SavedSection[]): SavedSection[] {
	const length = (s: LoopRange) => s.end - s.start;
	return sections.filter(
		(s) =>
			!sections.some(
				(o) => o.start <= s.start + SAME && o.end >= s.end - SAME && length(o) > length(s) + SAME
			)
	);
}

/**
 * Pull a range's ends onto the edges they all but touch. A section can't be shorter
 * than MIN_LOOP_SECONDS, so anything nearer than that would be a sliver to clean up.
 */
function snapToEdges(sections: SavedSection[], range: LoopRange, duration: number): LoopRange {
	const edges = [0, duration, ...structure(sections).flatMap((s) => [s.start, s.end])];
	const nearest = (time: number) => {
		const edge = edges.reduce((a, b) => (Math.abs(b - time) < Math.abs(a - time) ? b : a));
		return Math.abs(edge - time) < MIN_LOOP_SECONDS ? edge : hundredths(time);
	};
	let { start, end } = range;
	if (end - nearest(start) >= MIN_LOOP_SECONDS) start = nearest(start);
	if (nearest(end) - start >= MIN_LOOP_SECONDS) end = nearest(end);
	return { start, end };
}

/** The sections that would have to give way to a range, and how much each keeps */
function inTheWay(sections: SavedSection[], range: LoopRange) {
	return structure(sections)
		.filter((s) => s.start < range.end - SAME && s.end > range.start + SAME)
		.map((s) => ({
			id: s.id,
			before: range.start - s.start >= MIN_LOOP_SECONDS,
			after: s.end - range.end >= MIN_LOOP_SECONDS
		}))
		.filter((s) => s.before || s.after);
}

export function fitOf(sections: SavedSection[], range: LoopRange, duration: number): SectionFit {
	// All but on top of a section already: there's no making room for a second one
	const snapped = snapToEdges(sections, range, duration);
	if (sections.some((s) => sameRange(s, snapped))) return 'clear';
	const blocking = inTheWay(sections, range);
	if (blocking.length === 0) return 'clear';
	return inTheWay(sections, snapped).some((s) => s.before && s.after) ? 'within' : 'beside';
}

/**
 * Put a section in among the others: they keep what it doesn't cover. One it lands in
 * the middle of carries on after it under the same name. A section wholly inside the
 * new one, or inside another, is a part of it, and stays as it is.
 */
export function insertSection(
	sections: SavedSection[],
	range: LoopRange,
	duration: number,
	label?: string
): MarkResult {
	const fitted = snapToEdges(sections, range, duration);
	const blocking = new Map(inTheWay(sections, fitted).map((s) => [s.id, s]));
	const kept = sections.flatMap((section) => {
		const cut = blocking.get(section.id);
		if (!cut) return [section];
		const pieces: SavedSection[] = [];
		if (cut.before) pieces.push({ ...section, end: fitted.start });
		if (cut.after) {
			const id = cut.before ? crypto.randomUUID() : section.id;
			pieces.push({ ...section, id, start: fitted.end });
		}
		return pieces;
	});
	if (kept.length >= MAX_SECTIONS) return { ok: false, reason: 'limit' };
	return { ok: true, sections: tidySections(addSection(kept, fitted, label)) };
}

/** The section that starts right where this one ends */
export function sectionAfter(sections: SavedSection[], id: string): SavedSection | null {
	const section = sections.find((s) => s.id === id);
	if (!section) return null;
	return (
		sortSections(sections).find((s) => s.id !== id && Math.abs(s.start - section.end) < SAME) ??
		null
	);
}

/**
 * Take out the edge between a section and the one after it. A chosen name wins over a
 * number, and both notes are kept.
 */
export function joinWithNext(sections: SavedSection[], id: string): SavedSection[] {
	const next = sectionAfter(sections, id);
	if (!next) return sections;
	const noteWith = (s: SavedSection) =>
		[s.note, next.note].filter(Boolean).join(' / ').slice(0, MAX_NOTE_LENGTH) || undefined;
	return tidySections(
		sections
			.filter((s) => s.id !== next.id)
			.map((s) =>
				s.id === id
					? {
							...s,
							end: next.end,
							label: UNNAMED.test(s.label) ? next.label : s.label,
							note: noteWith(s)
						}
					: s
			)
	);
}

/** Seconds into a section before "previous" means its own start, like a CD player */
const RESTART_AFTER = 2;

/**
 * Where "previous" lands from here: the start of the section you're in, or the one
 * before it if you've only just entered. Null means the top of the song.
 */
export function previousSection(sections: SavedSection[], time: number): SavedSection | null {
	const sorted = sortSections(sections);
	for (let i = sorted.length - 1; i >= 0; i--) {
		if (sorted[i].start <= time - RESTART_AFTER) return sorted[i];
	}
	return null;
}

export function nextSection(sections: SavedSection[], time: number): SavedSection | null {
	return sortSections(sections).find((s) => s.start > time + SAME) ?? null;
}
