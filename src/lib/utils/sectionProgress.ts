import {
	MIN_LOOP_SECONDS,
	SPEED_DETENTS,
	type CleanMark,
	type LoopRange,
	type Stretch
} from './practicePrefs.js';
import { daysSince } from './gigPrep.js';
import { todayInZone } from './gigDate.js';

// How far along each section is. Marks belong to the stretch of the song they were
// earned on, not to a section: split a clean section and both halves are clean, join it
// to one that isn't and the pair isn't, and undoing either needs nothing put back.
// Marks at one speed never overlap, so how much of a section they cover just adds up.

/** Trimming a section's edge a little shouldn't cost it its marks */
const ENOUGH = 0.9;

/** Take a range out of the marks. What's left of one either side of it stays. */
function without<T extends Stretch>(marks: T[], range: LoopRange): T[] {
	return marks.flatMap((mark) => {
		if (mark.end <= range.start || mark.start >= range.end) return [mark];
		const left: T[] = [];
		if (range.start - mark.start >= MIN_LOOP_SECONDS) left.push({ ...mark, end: range.start });
		if (mark.end - range.end >= MIN_LOOP_SECONDS) left.push({ ...mark, start: range.end });
		return left;
	});
}

/** Note a stretch as just played */
export function addStretch(marks: Stretch[], range: LoopRange, at: number): Stretch[] {
	return [...without(marks, range), { start: range.start, end: range.end, at }];
}

export function removeClean(marks: CleanMark[], range: LoopRange, speed: number): CleanMark[] {
	return [
		...marks.filter((m) => m.speed !== speed),
		...without(
			marks.filter((m) => m.speed === speed),
			range
		)
	];
}

/** Call a stretch clean at a speed. Doing it again moves the date up to now. */
export function addClean(
	marks: CleanMark[],
	range: LoopRange,
	speed: number,
	at: number
): CleanMark[] {
	return [...removeClean(marks, range, speed), { start: range.start, end: range.end, speed, at }];
}

/** Since when the marks have covered a range, or null when too little of it is */
export function coveredSince(marks: Stretch[], range: LoopRange): number | null {
	const needed = (range.end - range.start) * ENOUGH;
	let covered = 0;
	for (const mark of [...marks].sort((a, b) => b.at - a.at)) {
		const shared = Math.min(mark.end, range.end) - Math.max(mark.start, range.start);
		if (shared <= 0) continue;
		covered += shared;
		if (covered >= needed) return mark.at;
	}
	return null;
}

export interface SpeedStep {
	speed: number;
	/** When it was last called clean at this speed */
	cleanAt: number | null;
	/** Clean at a faster speed, so this one is behind you */
	passed: boolean;
}

/** A range's speeds, slow to fast: the row the board draws */
export function speedSteps(marks: CleanMark[], range: LoopRange): SpeedStep[] {
	const steps = SPEED_DETENTS.map((speed) => ({
		speed,
		cleanAt: coveredSince(
			marks.filter((m) => m.speed === speed),
			range
		)
	}));
	const top = steps.findLastIndex((step) => step.cleanAt !== null);
	return steps.map((step, i) => ({ ...step, passed: i < top }));
}

/** "today", "yesterday", "6 days ago", by the calendar where the musician is */
export function agoText(at: number): string {
	const days = daysSince(todayInZone(null, new Date(at)), todayInZone());
	if (days <= 0) return 'today';
	return days === 1 ? 'yesterday' : `${days} days ago`;
}
