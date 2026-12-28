import { browser } from '$app/env';

/**
 * Footswitches: a Bluetooth page turner (which types keys, usually Page Down and Page
 * Up) or a MIDI pedal, bound to what a practice screen and the rig can do, so hands stay
 * on the guitar. The rules are here; the store in `stores/footswitch.svelte.ts` listens.
 */

export type FootAction =
	| 'playPause'
	| 'rewind'
	| 'toggleLoop'
	| 'back'
	| 'previousSection'
	| 'nextSection'
	| 'markClean'
	| 'toggleMetronome'
	| 'toggleTuner'
	| 'togglePedal'
	| 'toggleMonitor';

/**
 * What can be bound, in the order Settings lists them. Practice actions need a shed
 * screen; rig ones work on any page. Labels avoid "play": specs find the transport by
 * a button named Play, and a substring match would find these too.
 */
export const FOOT_ACTIONS: { action: FootAction; label: string; rig?: true }[] = [
	{ action: 'playPause', label: 'Start / stop' },
	{ action: 'rewind', label: 'Back to the top' },
	{ action: 'toggleLoop', label: 'Loop on / off' },
	{ action: 'back', label: 'Back 5 seconds' },
	{ action: 'previousSection', label: 'Previous section' },
	{ action: 'nextSection', label: 'Next section' },
	{ action: 'markClean', label: 'Mark it clean' },
	{ action: 'toggleMetronome', label: 'Metronome' },
	{ action: 'toggleTuner', label: 'Tuner', rig: true },
	{ action: 'togglePedal', label: 'NAM pedal', rig: true },
	{ action: 'toggleMonitor', label: 'Rig monitor', rig: true }
];

export type MidiKind = 'note' | 'cc' | 'pc';

export type FootBinding =
	| { source: 'key'; code: string; label: string }
	| {
			source: 'midi';
			kind: MidiKind;
			/** 1 to 16 */
			channel: number;
			number: number;
			/** A CC pedal that sends one message per press, alternating values */
			latching?: boolean;
	  };

export type FootBindings = Partial<Record<FootAction, FootBinding>>;

/** Most page turners send these, and nothing else in the app uses them */
export const DEFAULT_BINDINGS: FootBindings = {
	playPause: { source: 'key', code: 'PageDown', label: 'Page Down' },
	rewind: { source: 'key', code: 'PageUp', label: 'Page Up' }
};

const STORAGE_KEY = 'practice:footswitch:v1';

export interface MidiEvent {
	kind: MidiKind;
	channel: number;
	number: number;
	/** Velocity for a note, the value for a CC; a note-off is velocity 0 */
	value: number;
}

/** A MIDI message as a footswitch sees it, or null for everything else (clock, sysex…) */
export function parseMidi(data: ArrayLike<number>): MidiEvent | null {
	if (data.length < 2) return null;
	const type = data[0] & 0xf0;
	const channel = (data[0] & 0x0f) + 1;
	switch (type) {
		case 0x90:
			return { kind: 'note', channel, number: data[1], value: data[2] ?? 0 };
		case 0x80:
			return { kind: 'note', channel, number: data[1], value: 0 };
		case 0xb0:
			return { kind: 'cc', channel, number: data[1], value: data[2] ?? 0 };
		case 0xc0:
			return { kind: 'pc', channel, number: data[1], value: 127 };
		default:
			return null;
	}
}

/** The same pedal: one note, controller or program on one channel */
export function sameSource(binding: FootBinding, event: MidiEvent): boolean {
	return (
		binding.source === 'midi' &&
		binding.kind === event.kind &&
		binding.channel === event.channel &&
		binding.number === event.number
	);
}

/** Pressed down, as against let go: a CC counts from halfway up */
const PRESSED = 64;

/**
 * Whether a message is a press of a bound pedal. A note counts on the way down. A
 * momentary CC pedal sends a high value on press and a low one on release, so only the
 * crossing up counts; a latching one sends one message a press, so every one counts.
 * `previous` is the controller's last value, for telling a crossing from a repeat.
 */
export function isPress(binding: FootBinding, event: MidiEvent, previous?: number): boolean {
	if (!sameSource(binding, event) || binding.source !== 'midi') return false;
	if (event.kind === 'pc') return true;
	if (event.kind === 'note') return event.value > 0;
	if (binding.latching) return event.value !== previous;
	return event.value >= PRESSED && (previous === undefined || previous < PRESSED);
}

/**
 * Whether a CC pedal heard while learning is latching. A momentary pedal's press is a
 * high value with the low one following as it's let go; anything else is a latch.
 */
export function learnedLatching(first: number, releasedSoon: boolean): boolean {
	return first < PRESSED || !releasedSoon;
}

/** How a binding reads in Settings: "Page Down", "MIDI CC 64 · ch 1" */
export function describeBinding(binding: FootBinding | undefined): string {
	if (!binding) return 'Not set';
	if (binding.source === 'key') return binding.label;
	const what = binding.kind === 'note' ? 'note' : binding.kind === 'cc' ? 'CC' : 'program';
	return `MIDI ${what} ${binding.number} · ch ${binding.channel}`;
}

/** A key's name for Settings: "Page Down", "F5", "B" */
export function keyLabel(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
	if (e.key === ' ') return 'Space';
	if (e.key.length === 1) return e.key.toUpperCase();
	return e.key.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Which action, if any, a binding is already used for: one pedal does one thing */
export function actionFor(
	bindings: FootBindings,
	match: (binding: FootBinding) => boolean
): FootAction | null {
	for (const [action, binding] of Object.entries(bindings)) {
		if (binding && match(binding)) return action as FootAction;
	}
	return null;
}

function isAction(value: string): value is FootAction {
	return FOOT_ACTIONS.some((entry) => entry.action === value);
}

function sanitizeBinding(raw: unknown): FootBinding | null {
	if (!raw || typeof raw !== 'object') return null;
	const b = raw as Record<string, unknown>;
	if (b.source === 'key') {
		if (typeof b.code !== 'string' || !b.code || b.code.length > 40) return null;
		const label = typeof b.label === 'string' && b.label ? b.label.slice(0, 40) : b.code;
		return { source: 'key', code: b.code, label };
	}
	if (b.source === 'midi') {
		const int = (v: unknown, min: number, max: number) =>
			typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
		if (b.kind !== 'note' && b.kind !== 'cc' && b.kind !== 'pc') return null;
		if (!int(b.channel, 1, 16) || !int(b.number, 0, 127)) return null;
		return {
			source: 'midi',
			kind: b.kind,
			channel: b.channel as number,
			number: b.number as number,
			...(b.kind === 'cc' && b.latching === true ? { latching: true } : {})
		};
	}
	return null;
}

/** What's kept, read back with anything unreadable dropped. Nothing kept: the defaults. */
export function sanitizeBindings(raw: unknown): FootBindings {
	if (!raw || typeof raw !== 'object') return { ...DEFAULT_BINDINGS };
	const bindings: FootBindings = {};
	for (const [action, value] of Object.entries(raw as Record<string, unknown>)) {
		const binding = isAction(action) ? sanitizeBinding(value) : null;
		if (binding) bindings[action as FootAction] = binding;
	}
	return bindings;
}

export function loadBindings(): FootBindings {
	if (!browser) return { ...DEFAULT_BINDINGS };
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		return saved === null ? { ...DEFAULT_BINDINGS } : sanitizeBindings(JSON.parse(saved));
	} catch {
		return { ...DEFAULT_BINDINGS };
	}
}

export function saveBindings(bindings: FootBindings) {
	if (!browser) return;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
	} catch {
		// Blocked storage: the bindings still work for this visit
	}
}
