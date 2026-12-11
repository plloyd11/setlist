import { browser } from '$app/env';
import { peaksOf } from './audio.js';
import { LivePeaks } from './livePeaks.js';
import { rig } from './rig.svelte.js';
import { MODE_LABELS } from './rigFormat.js';
import { listTakes, saveTake } from './takeStore.js';
import {
	MAX_TAKE_SECONDS,
	MIN_TAKE_SECONDS,
	joinBlocks,
	nextTakeName,
	normalizeGain,
	peakOf,
	toPcm16,
	type Take,
	type TakeSource
} from './takes.js';
import { createWakeLock } from './wakeLock.js';
// A file of its own, never inlined: a worklet module is fetched by URL, and a data:
// URL is one more thing for a browser to refuse
import captureUrl from './takeCapture.worklet.js?url&no-inline';

/**
 * The recorder: one take at a time, from one of two places. **Rig** records the
 * rig's finished sound (amp, cab and all) from inside the rig's own audio graph, so
 * the take is what's in the headphones. **Mic** opens an input of its own and records
 * it plain, with nothing played back, for an acoustic or a hummed idea on a phone.
 *
 * Either way a worklet hands over mono samples as they arrive, and stopping turns
 * them into a take in this browser (takes.ts, takeStore.ts). Nothing is uploaded
 * here: sending a take to a band is the Demos upload, fed a file made from it.
 *
 * One instance for the app, like the rig, so the Rig page and Ideas show the same
 * recording. It only records what comes in. It doesn't play anything back while it
 * does, so there's no latency to line up; that starts with recording over a track.
 */

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'keeping';

/** As on the rig: Chrome's call processing wrecks an instrument */
const MIC_CONSTRAINTS: MediaTrackConstraints = {
	echoCancellation: false,
	noiseSuppression: false,
	autoGainControl: false
};

/** How long to wait for the worklet's last block. A closed context never answers. */
const FINISH_WAIT_MS = 300;
/** Quieter than this at its loudest, and nothing was plugged in or the mic was muted */
const SILENT_PEAK = 0.00001;

interface Input {
	context: AudioContext;
	from: AudioNode;
	label: string;
	/** Let go of the input: the rig's tap, or the mic and the context made for it */
	release: () => void;
}

interface Session {
	source: TakeSource;
	owner: string;
	input: Input;
	node: AudioWorkletNode;
	blocks: Float32Array[];
	frames: number;
	finished: Promise<void>;
	finish: () => void;
}

/** A context can only be given the processor once */
const loaded = new WeakSet<BaseAudioContext>();

async function loadCapture(context: AudioContext): Promise<void> {
	if (loaded.has(context)) return;
	await context.audioWorklet.addModule(captureUrl);
	loaded.add(context);
}

function describe(e: unknown): string {
	if (e instanceof DOMException) {
		if (e.name === 'NotAllowedError') {
			return 'Microphone access is blocked for this site. Allow it from the icon at the left of the address bar, then try again.';
		}
		if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') {
			return "That input isn't connected. Plug it in, or choose another.";
		}
		if (e.name === 'NotReadableError') {
			return 'Another app has that input. Close it and try again.';
		}
		if (e.name === 'QuotaExceededError') {
			return 'This browser is out of room for takes. Remove a few, then record again.';
		}
	}
	return "Couldn't record that. Try again.";
}

class Recorder {
	phase = $state<RecorderPhase>('idle');
	/** Where the take in progress is coming from */
	source = $state<TakeSource | null>(null);
	/** Length of the take in progress */
	seconds = $state(0);
	/** Peak level of what's being recorded, in dBFS, eased like a meter */
	peakDb = $state(-Infinity);
	error = $state<string | null>(null);
	/** Why the last take wasn't kept, when it's nobody's fault */
	note = $state<string | null>(null);
	/** The take just kept, until the next one starts */
	last = $state<Take | null>(null);
	/** Goes up with every take kept, so a list of them knows to read again */
	kept = $state(0);
	/** Inputs by name, once the browser will name them */
	mics = $state<{ id: string; label: string }[]>([]);

	#session: Session | null = null;
	#live: LivePeaks | null = null;
	/** The input went away while the take was still starting */
	#lost = false;
	#wakeLock = browser ? createWakeLock() : null;

	get supported(): boolean {
		return (
			browser && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined'
		);
	}

	get recording(): boolean {
		return this.phase === 'recording';
	}

	/**
	 * The waveform of the take in progress, for drawing it as it's played. Not
	 * reactive: read it once a frame while `phase` says there's a take. The last one
	 * stays until the next take starts, so a drawing can hold its final frame.
	 */
	get live(): LivePeaks | null {
		return this.#live;
	}

	/** Browsers only name inputs once access has been granted, so this may come back empty */
	async loadMics() {
		if (!this.supported) return;
		try {
			const devices = await navigator.mediaDevices.enumerateDevices();
			this.mics = devices
				.filter((device) => device.kind === 'audioinput' && device.label !== '')
				.map((device) => ({ id: device.deviceId, label: device.label }));
		} catch {
			this.mics = [];
		}
	}

	async start(source: TakeSource, owner: string, deviceId: string | null = null) {
		if (this.phase !== 'idle' || !this.supported) return;
		this.phase = 'starting';
		this.source = source;
		this.error = null;
		this.note = null;
		this.last = null;
		this.seconds = 0;
		this.peakDb = -Infinity;
		this.#lost = false;

		let input: Input | null = null;
		try {
			input = source === 'rig' ? this.#fromRig() : await this.#fromMic(deviceId);
			await loadCapture(input.context);
			if (this.#lost) throw new Error('lost');

			// One channel in, so a stereo input is mixed down on the way
			const node = new AudioWorkletNode(input.context, 'take-capture', {
				numberOfInputs: 1,
				numberOfOutputs: 1,
				outputChannelCount: [1],
				channelCount: 1,
				channelCountMode: 'explicit',
				channelInterpretation: 'speakers'
			});
			let finish = () => {};
			const finished = new Promise<void>((resolve) => (finish = resolve));
			const session: Session = {
				source,
				owner,
				input,
				node,
				blocks: [],
				frames: 0,
				finished,
				finish
			};
			node.port.onmessage = (event) => this.#receive(session, event.data);
			input.from.connect(node);
			// A node is only run if it leads somewhere. It puts out silence.
			node.connect(input.context.destination);
			await input.context.resume();
			if (this.#lost) {
				node.disconnect();
				throw new Error('lost');
			}

			this.#live = new LivePeaks(input.context.sampleRate);
			this.#session = session;
			this.phase = 'recording';
			this.#wakeLock?.start();
		} catch (e) {
			input?.release();
			this.error = this.#lost
				? 'The input went away before the take started.'
				: source === 'rig' && !input
					? 'Turn the rig on first: Monitor, on the Rig page.'
					: describe(e);
			this.phase = 'idle';
			this.source = null;
		}
	}

	/** Stop, and keep what was played. Resolves to the take, or null if there wasn't one. */
	async stop(): Promise<Take | null> {
		const session = this.#session;
		if (!session || this.phase !== 'recording') return null;
		this.phase = 'keeping';
		this.#session = null;
		this.#wakeLock?.stop();

		// What's left in the worklet's hands, then let the input go
		session.node.port.postMessage('finish');
		await Promise.race([
			session.finished,
			new Promise<void>((resolve) => setTimeout(resolve, FINISH_WAIT_MS))
		]);
		try {
			session.input.from.disconnect(session.node);
			session.node.disconnect();
		} catch {
			// Already gone with its context
		}
		session.node.port.onmessage = null;
		session.input.release();

		let take: Take | null = null;
		try {
			take = await this.#keep(session);
			if (take) {
				this.last = take;
				this.kept += 1;
			}
		} catch (e) {
			this.error = describe(e);
		} finally {
			this.phase = 'idle';
			this.source = null;
			this.seconds = 0;
			this.peakDb = -Infinity;
		}
		return take;
	}

	#fromRig(): Input {
		const tap = rig.tap(() => this.#inputClosed());
		if (!tap) throw new Error('rig off');
		const preset = rig.presets.find((saved) => saved.id === rig.activePresetId);
		return {
			context: tap.context,
			from: tap.node,
			label: preset?.name ?? MODE_LABELS[rig.settings.mode],
			release: tap.release
		};
	}

	async #fromMic(deviceId: string | null): Promise<Input> {
		const stream = await navigator.mediaDevices.getUserMedia({
			audio: { ...MIC_CONSTRAINTS, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) }
		});
		const track = stream.getAudioTracks()[0];
		track.addEventListener('ended', () => this.#inputClosed());
		void this.loadMics();
		const rate = track.getSettings().sampleRate;
		let context: AudioContext;
		try {
			// At the input's own rate where it says what that is, so nothing is resampled
			context = new AudioContext({
				latencyHint: 'playback',
				...(rate ? { sampleRate: rate } : {})
			});
		} catch {
			context = new AudioContext({ latencyHint: 'playback' });
		}
		return {
			context,
			from: context.createMediaStreamSource(stream),
			label: track.label || 'Microphone',
			release: () => {
				stream.getTracks().forEach((each) => each.stop());
				void context.close().catch(() => {});
			}
		};
	}

	/** The rig was turned off or changed input, or the mic was unplugged */
	#inputClosed() {
		if (this.phase === 'starting') this.#lost = true;
		else if (this.phase === 'recording') void this.stop();
	}

	#receive(session: Session, data: { type: string; samples?: Float32Array }) {
		if (data.type === 'finished') {
			session.finish();
			return;
		}
		if (data.type !== 'block' || !data.samples) return;
		session.blocks.push(data.samples);
		session.frames += data.samples.length;
		// Only the take that's still running moves the readings
		if (session !== this.#session) return;
		this.#live?.push(data.samples);

		const rate = session.input.context.sampleRate;
		const seconds = session.frames / rate;
		// The page shows whole seconds: no need to wake it 20 times for each
		if (Math.floor(seconds * 4) !== Math.floor(this.seconds * 4)) this.seconds = seconds;
		const peak = peakOf(data.samples);
		const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
		// Fast up, slow down, like the rig's meters
		const eased = Number.isFinite(this.peakDb) ? Math.max(db, this.peakDb - 3) : db;
		this.peakDb = eased < -120 ? -Infinity : eased;

		if (seconds >= MAX_TAKE_SECONDS) void this.stop();
	}

	async #keep(session: Session): Promise<Take | null> {
		const rate = session.input.context.sampleRate;
		const frames = Math.min(session.frames, Math.floor(MAX_TAKE_SECONDS * rate));
		if (frames / rate < MIN_TAKE_SECONDS) {
			this.note = 'That was too short to keep.';
			return null;
		}
		const samples = joinBlocks(session.blocks, frames);
		session.blocks = [];
		const peak = peakOf(samples);
		if (peak < SILENT_PEAK) {
			this.note =
				session.source === 'rig'
					? "Nothing came through the rig, so that take wasn't kept. Check the input and its gain."
					: "The microphone heard nothing, so that take wasn't kept. Check it isn't muted.";
			return null;
		}

		const take: Take = {
			id: crypto.randomUUID(),
			owner: session.owner,
			name: nextTakeName((await listTakes(session.owner)).map((each) => each.name)),
			createdAt: Date.now(),
			sampleRate: rate,
			frames,
			source: session.source,
			sourceLabel: session.input.label,
			peaks: peaksOf(samples),
			trim: null,
			sent: []
		};
		await saveTake(take, toPcm16(samples, normalizeGain(peak)));
		return take;
	}
}

export const recorder = new Recorder();
