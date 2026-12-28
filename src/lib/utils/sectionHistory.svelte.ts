import type { LoopRange, SavedSection } from './practicePrefs.js';

/** Enough to walk back a whole song's worth of marking */
const MAX_STEPS = 100;

/** The map, and the loop with it: trimming a section takes along the loop sitting on it */
export interface SectionState {
	sections: SavedSection[];
	loop: LoopRange | null;
}

interface SectionStep {
	/** What was done, to follow "Undo": "delete Chorus" */
	what: string;
	before: SectionState;
	after: SectionState;
}

export interface SectionMove {
	what: string;
	from: SectionState;
	to: SectionState;
}

const sameMap = (a: SavedSection[], b: SavedSection[]) =>
	a.length === b.length &&
	a.every((s, i) => {
		const o = b[i];
		return (
			s.id === o.id &&
			s.label === o.label &&
			s.note === o.note &&
			s.start === o.start &&
			s.end === o.end
		);
	});

/**
 * Undo and redo for a song's section map, while its screen is open. It keeps whole maps
 * rather than how to reverse each edit: they're 40 small rows at most, and a map put
 * back whole can't come back wrong.
 */
export class SectionHistory {
	#done = $state.raw<SectionStep[]>([]);
	#undone = $state.raw<SectionStep[]>([]);

	/** What Undo would take back, or null when there's nothing */
	get undoable(): string | null {
		return this.#done.at(-1)?.what ?? null;
	}

	get redoable(): string | null {
		return this.#undone.at(-1)?.what ?? null;
	}

	/** Note a change. One that left the map as it was isn't a step. */
	record(what: string, before: SectionState, after: SectionState) {
		if (sameMap(before.sections, after.sections)) return;
		this.#done = [...this.#done, { what, before, after }].slice(-MAX_STEPS);
		this.#undone = [];
	}

	undo(): SectionMove | null {
		const step = this.#done.at(-1);
		if (!step) return null;
		this.#done = this.#done.slice(0, -1);
		this.#undone = [...this.#undone, step];
		return { what: step.what, from: step.after, to: step.before };
	}

	redo(): SectionMove | null {
		const step = this.#undone.at(-1);
		if (!step) return null;
		this.#undone = this.#undone.slice(0, -1);
		this.#done = [...this.#done, step];
		return { what: step.what, from: step.before, to: step.after };
	}
}
