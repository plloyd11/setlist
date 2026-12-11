/**
 * The waveform of a take while it's still being played: the loudest sample in each
 * twentieth of a second, as it comes in. Slices are a length of time, not a count of
 * the worklet's blocks, so the picture moves at the same speed at any sample rate.
 *
 * Plain data on purpose. The recorder pushes to it about twenty times a second and
 * the canvas reads it once a frame, so nothing here is reactive.
 */

/** One bar of the live waveform */
export const LIVE_SLICE_SECONDS = 0.05;

export class LivePeaks {
	/** The loudest moment in each finished slice, raw (before the take is normalized) */
	readonly peaks: number[] = [];
	/** The loudest moment so far, which says how far up the picture can be scaled */
	runningPeak = 0;

	readonly #sliceFrames: number;
	#filled = 0;
	#max = 0;

	constructor(sampleRate: number) {
		this.#sliceFrames = Math.max(1, Math.round(sampleRate * LIVE_SLICE_SECONDS));
	}

	push(samples: Float32Array) {
		for (let i = 0; i < samples.length; i++) {
			const abs = Math.abs(samples[i]);
			if (abs > this.#max) this.#max = abs;
			if (++this.#filled === this.#sliceFrames) {
				this.peaks.push(this.#max);
				if (this.#max > this.runningPeak) this.runningPeak = this.#max;
				this.#filled = 0;
				this.#max = 0;
			}
		}
	}

	/** The slice still filling, so the head of the drawing doesn't wait for it */
	get partial(): number {
		return this.#filled > 0 ? this.#max : 0;
	}
}
