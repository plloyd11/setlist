import type { SupabaseClient } from '@supabase/supabase-js';
import type { SessionStep } from './sessionPlan.js';

/**
 * A session the musician builds for themselves: their pick of warm-ups, techniques and
 * songs, in their order, with the minutes they give each. Today offers it beside the
 * one it suggests. It lives in this browser, like the session length: no migration.
 */

const STORE_PREFIX = 'practice:own-session:v1:';
export const MAX_OWN_STEPS = 20;
export const MAX_STEP_MINUTES = 180;

export interface OwnStep {
	/** What it opens: an exercise, a technique (a `skills` row) or a song */
	ref: 'exercise' | 'skill' | 'song';
	id: string;
	/** Where it sits in the session's heat: an exercise is a warm-up or a technique's drill */
	kind: SessionStep['kind'];
	label: string;
	minutes: number;
}

export interface OwnSession {
	/** Whether Today runs this one or its own suggestion */
	active: boolean;
	steps: OwnStep[];
}

const REFS = ['exercise', 'skill', 'song'];
const KINDS = ['warm-up', 'technique', 'song'];

export function clampMinutes(value: unknown): number {
	const minutes = Math.round(Number(value));
	return Number.isFinite(minutes) ? Math.min(MAX_STEP_MINUTES, Math.max(1, minutes)) : 1;
}

export const stepKey = (step: Pick<OwnStep, 'ref' | 'id'>) => `${step.ref}-${step.id}`;

export function loadOwnSession(userId: string): OwnSession {
	try {
		const raw = JSON.parse(localStorage.getItem(STORE_PREFIX + userId) ?? 'null');
		if (raw && Array.isArray(raw.steps)) {
			const seen = new Set<string>();
			const steps = (raw.steps as OwnStep[])
				.filter(
					(step) =>
						step &&
						REFS.includes(step.ref) &&
						KINDS.includes(step.kind) &&
						typeof step.id === 'string' &&
						typeof step.label === 'string' &&
						// The same thing twice would be one address twice, and a plan finds its
						// place by address
						!seen.has(stepKey(step)) &&
						!!seen.add(stepKey(step))
				)
				.slice(0, MAX_OWN_STEPS)
				.map((step) => ({ ...step, minutes: clampMinutes(step.minutes) }));
			return { active: raw.active === true, steps };
		}
	} catch {
		// Blocked or corrupt storage: start with nothing built
	}
	return { active: false, steps: [] };
}

export function saveOwnSession(userId: string, session: OwnSession) {
	try {
		localStorage.setItem(STORE_PREFIX + userId, JSON.stringify(session));
	} catch {
		// Blocked storage: it lasts as long as this page does
	}
}

export function hrefOfStep(step: Pick<OwnStep, 'ref' | 'id'>): string {
	if (step.ref === 'exercise') return `/exercises/${step.id}?from=/practice`;
	if (step.ref === 'skill') return `/practice/techniques/${step.id}`;
	return `/songs/${step.id}/practice?from=/practice`;
}

/** The steps as Today draws and runs any session */
export function toSessionSteps(steps: OwnStep[]): SessionStep[] {
	return steps.map((step) => ({
		kind: step.kind,
		key: stepKey(step),
		href: hrefOfStep(step),
		label: step.label,
		seconds: step.minutes * 60,
		status: null,
		hasAudio: false,
		hasChart: false
	}));
}

/** Today's suggestion as a starting point. Its keys are `{ref}-{id}`, as the page load makes them. */
export function fromSuggestion(steps: SessionStep[]): OwnStep[] {
	return steps.flatMap((step) => {
		const cut = step.key.indexOf('-');
		const ref = step.key.slice(0, cut);
		if (!REFS.includes(ref)) return [];
		return [
			{
				ref: ref as OwnStep['ref'],
				id: step.key.slice(cut + 1),
				kind: step.kind,
				label: step.label,
				minutes: clampMinutes(step.seconds / 60)
			}
		];
	});
}

export function moveStep(steps: OwnStep[], index: number, by: -1 | 1): OwnStep[] {
	const to = index + by;
	if (to < 0 || to >= steps.length) return steps;
	const next = [...steps];
	[next[index], next[to]] = [next[to], next[index]];
	return next;
}

/** How long a newly added step gets, until it's told otherwise */
const DEFAULT_MINUTES = { 'warm-up': 3, technique: 10, song: 15 } as const;

/**
 * Everything a session can be built from: the musician's exercises, techniques and
 * songs (their own and their bands', as RLS returns them). Null if it couldn't be read.
 */
export async function loadCatalog(supabase: SupabaseClient): Promise<OwnStep[] | null> {
	const [exercises, skills, songs] = await Promise.all([
		supabase
			.from('exercises')
			.select('id, title, target_seconds, skill_id, routine_position')
			.order('title'),
		supabase.from('skills').select('id, title').order('title'),
		supabase.from('songs').select('id, title').order('title')
	]);
	if (exercises.error || skills.error || songs.error) return null;

	return [
		...(exercises.data ?? []).map((exercise): OwnStep => {
			// As the log sees it: a technique's drill out of the routine counts as technique
			const kind =
				exercise.skill_id && exercise.routine_position === null ? 'technique' : 'warm-up';
			return {
				ref: 'exercise',
				id: exercise.id,
				kind,
				label: exercise.title,
				minutes: exercise.target_seconds
					? clampMinutes(exercise.target_seconds / 60)
					: DEFAULT_MINUTES[kind]
			};
		}),
		...(skills.data ?? []).map((skill): OwnStep => ({
			ref: 'skill',
			id: skill.id,
			kind: 'technique',
			label: skill.title,
			minutes: DEFAULT_MINUTES.technique
		})),
		...(songs.data ?? []).map((song): OwnStep => ({
			ref: 'song',
			id: song.id,
			kind: 'song',
			label: song.title,
			minutes: DEFAULT_MINUTES.song
		}))
	];
}

/** Drop steps whose song, technique or exercise is gone, and take the names things have now */
export function reconcile(steps: OwnStep[], catalog: OwnStep[]): OwnStep[] {
	const current = new Map(catalog.map((item) => [stepKey(item), item]));
	return steps.flatMap((step) => {
		const now = current.get(stepKey(step));
		return now ? [{ ...step, label: now.label, kind: now.kind }] : [];
	});
}

/** What a search of the catalog offers: not what's already in, names that start with it first */
export function matchCatalog(
	catalog: OwnStep[],
	steps: OwnStep[],
	query: string,
	limit = 8
): OwnStep[] {
	const taken = new Set(steps.map(stepKey));
	const wanted = query.trim().toLowerCase();
	const rank = (item: OwnStep) => {
		const at = item.label.toLowerCase().indexOf(wanted);
		return at < 0 ? -1 : at === 0 ? 0 : 1;
	};
	return catalog
		.filter((item) => !taken.has(stepKey(item)) && rank(item) >= 0)
		.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label))
		.slice(0, limit);
}
