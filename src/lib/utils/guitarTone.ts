import { AXIS_HZ, midLevel } from './rigResponse.js';

/** About a second and a half at fifteen looks a second */
const ENOUGH = 22;
/**
 * About eight seconds: long enough to even the notes out, short enough that a change
 * of pickup shows without starting over
 */
const MEMORY = 120;
/** Quieter than this isn't playing */
const SILENCE_DB = -65;
/** Nor is a note this far under the loudest one lately: it's the hum between notes */
const TAIL_DB = 30;

/** Each point's neighbours within a third of an octave, and how much each counts */
const NEIGHBOURS = AXIS_HZ.map((centre) =>
	AXIS_HZ.flatMap((hz, index) => {
		const away = Math.abs(Math.log2(hz / centre)) * 3;
		return away < 1 ? [{ index, weight: 0.5 + 0.5 * Math.cos(Math.PI * away) }] : [];
	})
);

/**
 * The tone of whatever is plugged in, averaged over the last several seconds of
 * playing: the pickup, the strings and the hands together. Notes come and go in it, so
 * what's left is the shape they share. Fed about fifteen times a second.
 */
export class GuitarTone {
	#average: number[] = [];
	#looks = 0;
	#loudest = -Infinity;

	/**
	 * One look: an analyser's bins in dB, and the level of the same stretch in dBFS.
	 * Silence and dying notes are left out, so the curve stays put when the playing stops.
	 */
	feed(bins: Float32Array, levelDb: number, sampleRate: number, fftSize: number) {
		if (!Number.isFinite(levelDb) || levelDb <= SILENCE_DB) return;
		this.#loudest = Math.max(levelDb, this.#loudest - 0.02);
		if (levelDb <= this.#loudest - TAIL_DB) return;

		// The power up to each bin, so any band's share is one subtraction
		const upTo = new Float64Array(bins.length + 1);
		for (let bin = 0; bin < bins.length; bin++) {
			const power = bin > 0 && Number.isFinite(bins[bin]) ? Math.pow(10, bins[bin] / 10) : 0;
			upTo[bin + 1] = upTo[bin] + power;
		}
		const total = upTo[bins.length];
		if (!(total > 0)) return;
		const sumTo = (hz: number) => {
			const place = Math.min(bins.length, Math.max(0, (hz / sampleRate) * fftSize + 0.5));
			const bin = Math.min(bins.length - 1, Math.floor(place));
			return upTo[bin] + (upTo[bin + 1] - upTo[bin]) * (place - bin);
		};

		// A third of an octave round each point blurs the overtones together. Each look
		// counts the same, however hard the note was hit.
		const side = Math.pow(2, 1 / 6);
		this.#looks += 1;
		const share = 1 / Math.min(this.#looks, MEMORY);
		this.#average = AXIS_HZ.map((hz, i) => {
			const now = (sumTo(hz * side) - sumTo(hz / side)) / total;
			const before = this.#average[i] ?? now;
			return before + (now - before) * share;
		});
	}

	/** The shape in dB with its mids at 0, or null until there's been enough playing */
	get curve(): number[] | null {
		if (this.#looks < ENOUGH) return null;
		const db = NEIGHBOURS.map((neighbours) => {
			let sum = 0;
			let weights = 0;
			for (const { index, weight } of neighbours) {
				sum += this.#average[index] * weight;
				weights += weight;
			}
			return 10 * Math.log10(Math.max(sum / weights, 1e-12));
		});
		// A guitar with one tall hump is moved down, so the hump stays on the display
		const middle = Math.max(midLevel(db), Math.max(...db) - 9);
		return db.map((value) => value - middle);
	}
}
