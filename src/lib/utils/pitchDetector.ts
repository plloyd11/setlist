/**
 * The tuner's ear: the McLeod pitch method (a normalised autocorrelation, then the first
 * peak that's nearly as strong as the strongest). It copes with a guitar's strong
 * overtones, which fool a plain autocorrelation into reading an octave out. Pure, so the
 * rig feeds it blocks and the rules can be read on their own.
 */

/** A five-string bass's low B is 30.9 Hz */
export const MIN_HZ = 30;
/** Past the 24th fret of a guitar's high E */
export const MAX_HZ = 1400;
/** Under this, a block is a chord, noise or a note dying away, and isn't read */
const MIN_CLARITY = 0.8;
/** A peak this close to the strongest is the fundamental; later ones are its multiples */
const PEAK_THRESHOLD = 0.9;
/** Quieter than this and the last note is held, as a tuner pedal does */
export const SILENT_DB = -50;
/** Readings smoothed together: at the rig's ~20 a second, a quarter of a second */
const HISTORY = 5;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export interface Pitch {
	hz: number;
	/** 0 to 1: how periodic the block is */
	clarity: number;
}

export interface TunerReading {
	name: string;
	octave: number;
	/** How far off the nearest note, -50 to +50 */
	cents: number;
	hz: number;
	/** The last note heard, kept up while nothing's being played */
	held: boolean;
}

/** Average neighbours down to around 24 kHz: plenty for 1.4 kHz, and far less work */
function decimate(samples: Float32Array, factor: number): Float32Array {
	if (factor <= 1) return samples;
	const out = new Float32Array(Math.floor(samples.length / factor));
	for (let i = 0; i < out.length; i++) {
		let sum = 0;
		for (let j = 0; j < factor; j++) sum += samples[i * factor + j];
		out[i] = sum / factor;
	}
	return out;
}

/** The fundamental of a block of samples, or null if there isn't a clear one */
export function detectPitch(samples: Float32Array, sampleRate: number): Pitch | null {
	const factor = Math.max(1, Math.round(sampleRate / 24000));
	const x = decimate(samples, factor);
	const rate = sampleRate / factor;
	const n = x.length;
	const minLag = Math.max(2, Math.floor(rate / MAX_HZ));
	const maxLag = Math.min(n - 1, Math.ceil(rate / MIN_HZ));
	if (maxLag <= minLag) return null;

	// NSDF: 2·r(τ) / m(τ), where m is the energy of the two overlapping windows. m is kept
	// up to date as τ grows, by taking off the two samples that fall out of the overlap.
	const nsdf = new Float32Array(maxLag + 1);
	let m = 0;
	for (let i = 0; i < n; i++) m += 2 * x[i] * x[i];
	for (let lag = 0; lag <= maxLag; lag++) {
		let r = 0;
		for (let i = 0; i < n - lag; i++) r += x[i] * x[i + lag];
		nsdf[lag] = m > 0 ? (2 * r) / m : 0;
		m -= x[lag] * x[lag] + x[n - 1 - lag] * x[n - 1 - lag];
	}

	// One key maximum for each stretch above zero, after the first dip below it
	const peaks: number[] = [];
	let lag = 1;
	while (lag < maxLag && nsdf[lag] > 0) lag++;
	while (lag < maxLag) {
		while (lag < maxLag && nsdf[lag] <= 0) lag++;
		let best = -1;
		while (lag < maxLag && nsdf[lag] > 0) {
			if (lag >= minLag && (best < 0 || nsdf[lag] > nsdf[best])) best = lag;
			lag++;
		}
		if (best >= 0) peaks.push(best);
	}
	if (peaks.length === 0) return null;

	const highest = Math.max(...peaks.map((p) => nsdf[p]));
	const chosen = peaks.find((p) => nsdf[p] >= PEAK_THRESHOLD * highest)!;
	if (nsdf[chosen] < MIN_CLARITY) return null;

	// A parabola through the peak and its neighbours puts it between samples
	const a = nsdf[chosen - 1];
	const b = nsdf[chosen];
	const c = nsdf[chosen + 1];
	const shift = a - 2 * b + c === 0 ? 0 : (0.5 * (a - c)) / (a - 2 * b + c);
	const period = chosen + Math.max(-1, Math.min(1, shift));
	const hz = rate / period;
	if (hz < MIN_HZ || hz > MAX_HZ) return null;
	return { hz, clarity: b };
}

/** The nearest note to a frequency, at A4 = 440 Hz, named with sharps */
export function noteFor(hz: number): Omit<TunerReading, 'held'> {
	const midi = 69 + 12 * Math.log2(hz / 440);
	const nearest = Math.round(midi);
	return {
		name: NOTE_NAMES[((nearest % 12) + 12) % 12],
		octave: Math.floor(nearest / 12) - 1,
		// `|| 0` so dead on reads 0, not -0
		cents: Math.round((midi - nearest) * 100) || 0,
		hz
	};
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Steadies the readings for the display: the median of the last few, so one bad block
 * doesn't twitch the needle. Moving to another string starts afresh rather than dragging
 * the old note along. Quiet, or nothing clear, holds the last note.
 */
export class PitchTracker {
	#history: number[] = [];
	#last: TunerReading | null = null;

	feed(samples: Float32Array, sampleRate: number): TunerReading | null {
		let squares = 0;
		for (const sample of samples) squares += sample * sample;
		const rms = Math.sqrt(squares / samples.length);
		const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
		const pitch = db > SILENT_DB ? detectPitch(samples, sampleRate) : null;
		if (!pitch) return this.#last ? { ...this.#last, held: true } : null;

		// More than a semitone from where it was: another string, not a wobble
		const current = this.#history.length > 0 ? median(this.#history) : null;
		if (current && Math.abs(12 * Math.log2(pitch.hz / current)) > 1) this.#history = [];
		this.#history.push(pitch.hz);
		if (this.#history.length > HISTORY) this.#history.shift();

		this.#last = { ...noteFor(median(this.#history)), held: false };
		return this.#last;
	}

	reset() {
		this.#history = [];
		this.#last = null;
	}
}
