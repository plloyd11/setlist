import { browser } from '$app/env';
import {
	FOOT_ACTIONS,
	actionFor,
	isPress,
	keyLabel,
	learnedLatching,
	loadBindings,
	parseMidi,
	sameSource,
	saveBindings,
	DEFAULT_BINDINGS,
	type FootAction,
	type FootBinding,
	type FootBindings,
	type MidiEvent
} from '#lib/utils/footswitch.js';
import { rig } from '#lib/utils/rig.svelte.js';

/** Return false when the press wasn't for you after all (no audio to start, say) */
export type FootHandlers = Partial<Record<FootAction, () => boolean | void>>;

export type MidiState = 'off' | 'asking' | 'on' | 'blocked' | 'unsupported';

/** How long a momentary CC pedal has to send its release while it's being learned */
const RELEASE_WINDOW_MS = 1000;

/** Keys that only change another key, or that a keyboard user can't do without */
const UNBINDABLE = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape']);
/** What a focused button or link does with these is its own: they're never a pedal there */
const ACTIVATES = new Set(['Enter', ' ']);

const RIG_ACTIONS = new Set<FootAction>(
	FOOT_ACTIONS.filter((entry) => entry.rig).map((entry) => entry.action)
);

/**
 * The footswitch, for the whole app. Keys are heard in the capture phase, so a bound
 * pedal wins over a focused knob (which would take Page Up and Page Down); a key only
 * gets claimed when something acted on it, so Page Down still scrolls a song list.
 * MIDI asks the browser for access only once a MIDI pedal is bound or being learned.
 *
 * A shed screen hands over what its pedals do with `handle()`; the rig's are handled
 * here, so the tuner and the pedal answer on every page.
 */
class Footswitch {
	bindings = $state<FootBindings>({ ...DEFAULT_BINDINGS });
	/** The action waiting for a pedal to be pressed, in Settings */
	learning = $state<FootAction | null>(null);
	midi = $state<MidiState>('off');
	/** MIDI inputs plugged in, by name */
	midiInputs = $state<string[]>([]);
	/** The last bound press heard, handled or not: Settings flashes a lamp for it */
	heard = $state<{ action: FootAction; at: number } | null>(null);

	#connected = false;
	#handlers: FootHandlers[] = [];
	#access: MIDIAccess | null = null;
	/** Each controller's last value, for telling a press from a release */
	#controllers = new Map<string, number>();
	/** A CC pedal just learned, waiting to see if it sends a release */
	#pendingCc: {
		action: FootAction;
		event: MidiEvent;
		timer: ReturnType<typeof setTimeout>;
	} | null = null;

	/** From the app layout. Safe to call again. */
	connect() {
		if (!browser || this.#connected) return;
		this.#connected = true;
		this.bindings = loadBindings();
		window.addEventListener('keydown', this.#handleKey, { capture: true });
		if (Object.values(this.bindings).some((binding) => binding?.source === 'midi')) {
			void this.enableMidi();
		}
	}

	/** What a page's pedals do while it's open. The newest page's handlers win. */
	handle(handlers: FootHandlers): () => void {
		this.#handlers.push(handlers);
		return () => {
			this.#handlers = this.#handlers.filter((entry) => entry !== handlers);
		};
	}

	/**
	 * Wait for the next key or MIDI message, and bind it to `action`. MIDI listens too
	 * if access was given before; asking for it is its own button, so binding a page
	 * turner never brings up the browser's MIDI prompt.
	 */
	learn(action: FootAction) {
		this.learning = action;
		void this.#midiIfAllowed();
	}

	/** MIDI without a prompt: only when the browser says access was already given */
	async #midiIfAllowed() {
		if (this.#access || !browser || !('permissions' in navigator)) return;
		try {
			const status = await navigator.permissions.query({ name: 'midi' as PermissionName });
			if (status.state === 'granted') await this.enableMidi();
		} catch {
			// The browser won't say: wait for the button
		}
	}

	cancelLearning() {
		this.learning = null;
	}

	clear(action: FootAction) {
		const next = { ...this.bindings };
		delete next[action];
		this.#save(next);
	}

	resetToDefaults() {
		this.#save({ ...DEFAULT_BINDINGS });
	}

	/** Ask for MIDI. Settings' button asks again after a refusal; nothing else does. */
	async enableMidi(again = false): Promise<boolean> {
		if (!browser) return false;
		if (this.#access) return true;
		if (!('requestMIDIAccess' in navigator)) {
			this.midi = 'unsupported';
			return false;
		}
		if (this.midi === 'asking' || (this.midi === 'blocked' && !again)) return false;
		this.midi = 'asking';
		try {
			const access = await navigator.requestMIDIAccess();
			this.#access = access;
			// Pedals plugged in later are picked up as they arrive
			access.addEventListener('statechange', () => this.#attachInputs());
			this.#attachInputs();
			this.midi = 'on';
			return true;
		} catch {
			this.midi = 'blocked';
			return false;
		}
	}

	#attachInputs() {
		const access = this.#access;
		if (!access) return;
		const names: string[] = [];
		for (const input of access.inputs.values()) {
			input.onmidimessage = this.#handleMidi;
			if (input.state === 'connected') names.push(input.name || 'MIDI device');
		}
		this.midiInputs = names;
	}

	#save(next: FootBindings) {
		this.bindings = next;
		saveBindings(next);
	}

	/** Bind, taking the same pedal off anything else: one pedal does one thing */
	#bind(action: FootAction, binding: FootBinding) {
		const next: FootBindings = {};
		for (const [other, existing] of Object.entries(this.bindings) as [FootAction, FootBinding][]) {
			if (other !== action && !sameBinding(existing, binding)) next[other] = existing;
		}
		next[action] = binding;
		this.#save(next);
		this.learning = null;
	}

	/** The key a held pedal is repeating, when its first press was acted on */
	#held: string | null = null;

	#handleKey = (e: KeyboardEvent) => {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const target = e.target as Element | null;
		const onControl = !!target?.closest('button, a') && ACTIVATES.has(e.key);
		if (this.learning) {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				this.learning = null;
				return;
			}
			// Tab moves focus, and Enter or Space on a button presses it (Cancel, say):
			// binding those would trap a keyboard user
			const typing = !!target?.closest('input, textarea, select, [contenteditable]');
			if (e.repeat || UNBINDABLE.has(e.key) || onControl || typing) return;
			e.preventDefault();
			e.stopPropagation();
			this.#bind(this.learning, { source: 'key', code: e.code, label: keyLabel(e) });
			return;
		}
		if (onControl) return;
		if (target?.closest('input, textarea, select, [contenteditable], dialog')) return;
		const action = actionFor(
			this.bindings,
			(binding) => binding.source === 'key' && binding.code === e.code
		);
		if (!action) return;
		// Held down, a page turner repeats: one press, and the page doesn't scroll meanwhile
		if (e.repeat) {
			if (this.#held === e.code) {
				e.preventDefault();
				e.stopPropagation();
			}
			return;
		}
		this.#held = this.#press(action) ? e.code : null;
		if (this.#held) {
			e.preventDefault();
			e.stopPropagation();
		}
	};

	#handleMidi = (e: MIDIMessageEvent) => {
		const event = e.data ? parseMidi(e.data) : null;
		if (!event) return;
		const key = `${event.kind}:${event.channel}:${event.number}`;
		const previous = this.#controllers.get(key);
		if (event.kind === 'cc') this.#controllers.set(key, event.value);

		// A CC pedal just learned: a quick release means it's momentary
		const pending = this.#pendingCc;
		if (
			pending &&
			pending.event.channel === event.channel &&
			pending.event.number === event.number
		) {
			if (event.kind === 'cc' && event.value < 64) {
				clearTimeout(pending.timer);
				this.#pendingCc = null;
				const binding = this.bindings[pending.action];
				if (binding?.source === 'midi') {
					const latching = learnedLatching(pending.event.value, true);
					this.#save({
						...this.bindings,
						[pending.action]: { ...binding, latching: latching || undefined }
					});
				}
				return;
			}
		}

		if (this.learning) {
			// A note's release isn't a pedal being pressed
			if (event.kind === 'note' && event.value === 0) return;
			const action = this.learning;
			// Latching until a release says otherwise
			this.#bind(action, {
				source: 'midi',
				kind: event.kind,
				channel: event.channel,
				number: event.number,
				...(event.kind === 'cc' ? { latching: true } : {})
			});
			// A press that's high may be followed by its release: watch for one
			if (event.kind === 'cc') {
				if (pending) clearTimeout(pending.timer);
				this.#pendingCc = learnedLatching(event.value, true)
					? null
					: {
							action,
							event,
							timer: setTimeout(() => (this.#pendingCc = null), RELEASE_WINDOW_MS)
						};
			}
			return;
		}

		const action = actionFor(this.bindings, (binding) => isPress(binding, event, previous));
		if (action) this.#press(action);
	};

	/** Run what a pedal's bound to. True when something acted on it. */
	#press(action: FootAction): boolean {
		this.heard = { action, at: performance.now() };
		let handled = false;
		if (action === 'toggleTuner') {
			// Only where its reading is on screen: tuning blind would just mute the headphones
			if (rig.tunerViews > 0) {
				void rig.setTuner(!rig.tunerOn);
				handled = true;
			}
		} else if (RIG_ACTIONS.has(action)) {
			rig.init();
			if (action === 'togglePedal') rig.setPedalOn(!rig.settings.pedalOn);
			else if (action === 'toggleMonitor') void rig.toggle();
			handled = true;
		} else {
			for (let i = this.#handlers.length - 1; i >= 0; i--) {
				const run = this.#handlers[i][action];
				if (run && run() !== false) {
					handled = true;
					break;
				}
			}
		}
		// The practice clock counts a press as someone being there, as it does a key
		if (handled) window.dispatchEvent(new CustomEvent('footswitch', { detail: { action } }));
		return handled;
	}
}

function sameBinding(a: FootBinding, b: FootBinding): boolean {
	if (a.source === 'key' || b.source === 'key') {
		return a.source === 'key' && b.source === 'key' && a.code === b.code;
	}
	return a.kind === b.kind && a.channel === b.channel && a.number === b.number;
}

export const footswitch = new Footswitch();
