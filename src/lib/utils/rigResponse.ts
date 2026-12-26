/**
 * What the rig's filters and cabs do across the range of hearing, for the Rig page's
 * display. The filters are worked out with the same formulas a BiquadFilterNode uses
 * (the Audio EQ Cookbook's), so the picture shows what the chain plays. No audio
 * context needed, and nothing here touches the browser.
 */

/** The amp's tone stack, in the order `RigSetup.tone` keeps them */
export const TONE_BANDS = ['bass', 'mid', 'treble', 'presence', 'depth'] as const;
export type ToneBand = (typeof TONE_BANDS)[number];

type FilterKind = 'lowshelf' | 'highshelf' | 'peaking' | 'highpass' | 'lowpass';

export interface Filter {
	kind: FilterKind;
	hz: number;
	/** Shelves have none: theirs is fixed */
	q: number;
	db: number;
}

/** Where each band sits and how wide it is */
export const TONE_FILTERS: Record<ToneBand, { kind: FilterKind; hz: number; q: number }> = {
	bass: { kind: 'lowshelf', hz: 150, q: Math.SQRT1_2 },
	mid: { kind: 'peaking', hz: 650, q: 0.7 },
	treble: { kind: 'highshelf', hz: 2200, q: Math.SQRT1_2 },
	presence: { kind: 'peaking', hz: 4200, q: 0.8 },
	depth: { kind: 'peaking', hz: 95, q: 1.1 }
};

/** A cut's Q is in dB on a BiquadFilterNode, and the chain leaves it at the default, 1 */
export const CUT_Q = Math.pow(10, 1 / 20);

/** A tone knob runs 0 to 10 and is flat at 5: 2 dB a number, 10 dB either way */
export function toneToDb(value: number): number {
	return (value - 5) * 2;
}

export function dbToTone(db: number): number {
	return 5 + db / 2;
}

/**
 * The display's frequency axis. A little past 20 Hz and 20 kHz at each end, so a cut
 * that's off sits just inside the edge and can still be taken hold of.
 */
export const AXIS_LOW = 16;
export const AXIS_HIGH = 23_000;
export const AXIS_HZ: number[] = Array.from(
	{ length: 220 },
	(_, i) => AXIS_LOW * Math.pow(AXIS_HIGH / AXIS_LOW, i / 219)
);

function coefficients({ kind, hz, q, db }: Filter, sampleRate: number) {
	const w = (2 * Math.PI * Math.min(hz, sampleRate / 2)) / sampleRate;
	const cos = Math.cos(w);
	const alpha = Math.sin(w) / (2 * q);
	const A = Math.pow(10, db / 40);
	const r = 2 * Math.sqrt(A) * alpha;
	switch (kind) {
		case 'highpass':
			return {
				b: [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2],
				a: [1 + alpha, -2 * cos, 1 - alpha]
			};
		case 'lowpass':
			return {
				b: [(1 - cos) / 2, 1 - cos, (1 - cos) / 2],
				a: [1 + alpha, -2 * cos, 1 - alpha]
			};
		case 'peaking':
			return {
				b: [1 + alpha * A, -2 * cos, 1 - alpha * A],
				a: [1 + alpha / A, -2 * cos, 1 - alpha / A]
			};
		case 'lowshelf':
			return {
				b: [
					A * (A + 1 - (A - 1) * cos + r),
					2 * A * (A - 1 - (A + 1) * cos),
					A * (A + 1 - (A - 1) * cos - r)
				],
				a: [A + 1 + (A - 1) * cos + r, -2 * (A - 1 + (A + 1) * cos), A + 1 + (A - 1) * cos - r]
			};
		case 'highshelf':
			return {
				b: [
					A * (A + 1 + (A - 1) * cos + r),
					-2 * A * (A - 1 + (A + 1) * cos),
					A * (A + 1 + (A - 1) * cos - r)
				],
				a: [A + 1 - (A - 1) * cos + r, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - r]
			};
	}
}

/** Several filters one after another, in dB at each frequency */
export function filterResponse(
	filters: Filter[],
	sampleRate: number,
	hz: readonly number[] = AXIS_HZ
): number[] {
	const all = filters.map((filter) => coefficients(filter, sampleRate));
	return hz.map((frequency) => {
		const w = (2 * Math.PI * Math.min(frequency, sampleRate * 0.499)) / sampleRate;
		const c1 = Math.cos(w);
		const s1 = Math.sin(w);
		const c2 = Math.cos(2 * w);
		const s2 = Math.sin(2 * w);
		const power = ([k0, k1, k2]: number[]) =>
			(k0 + k1 * c1 + k2 * c2) ** 2 + (k1 * s1 + k2 * s2) ** 2;
		return all.reduce(
			(db, { a, b }) => db + 10 * Math.log10(Math.max(1e-30, power(b) / Math.max(1e-30, power(a)))),
			0
		);
	});
}

/** An IR's response as real and imaginary parts, so two can be added as the chain adds them */
export interface CabResponse {
	re: Float64Array;
	im: Float64Array;
}

/** Past this an IR is the room, not the shape of the cab */
const MAX_TAPS = 8192;

export function cabResponse(
	taps: Float32Array,
	sampleRate: number,
	hz: readonly number[] = AXIS_HZ
): CabResponse {
	const count = Math.min(taps.length, MAX_TAPS);
	const re = new Float64Array(hz.length);
	const im = new Float64Array(hz.length);
	hz.forEach((frequency, index) => {
		const w = (2 * Math.PI * frequency) / sampleRate;
		// Each step turns by the same angle: turn a unit arrow, rather than take a sine a sample
		const stepR = Math.cos(w);
		const stepI = -Math.sin(w);
		let r = 1;
		let i = 0;
		for (let n = 0; n < count; n++) {
			re[index] += taps[n] * r;
			im[index] += taps[n] * i;
			const next = r * stepR - i * stepI;
			i = r * stepI + i * stepR;
			r = next;
		}
	});
	return { re, im };
}

/** The level in the middle of the mids: what a curve is set around, and one deep notch can't move */
export function midLevel(db: readonly number[], hz: readonly number[] = AXIS_HZ): number {
	const mids = db.filter((_, i) => hz[i] >= 150 && hz[i] <= 5000).sort((a, b) => a - b);
	return mids.length > 0 ? mids[Math.floor((mids.length * 6) / 10)] : 0;
}

/**
 * One cab, or two mixed by `shares`, in dB with its mids at 0: the shape is what's
 * read, not the level. Null with nothing to draw.
 */
export function blendedCab(
	cabs: [CabResponse | undefined, CabResponse | undefined],
	shares: [number, number]
): number[] | null {
	if (!cabs[0] && !cabs[1]) return null;
	const db = AXIS_HZ.map((_, i) => {
		let re = 0;
		let im = 0;
		cabs.forEach((cab, slot) => {
			if (!cab) return;
			re += cab.re[i] * shares[slot];
			im += cab.im[i] * shares[slot];
		});
		return 10 * Math.log10(Math.max(re * re + im * im, 1e-12));
	});
	const middle = midLevel(db);
	return db.map((value) => value - middle);
}

/** An AnalyserNode's Blackman window lets this much of a steady tone through */
const ANALYSER_WINDOW_DB = -20 * Math.log10(0.42 / 2);

/**
 * An analyser's bins read off at the display's frequencies, a full-scale tone at 0 dB.
 * Lows and highs are evened up by 3 dB an octave, as a spectrum is usually drawn.
 */
export function spectrumAt(bins: Float32Array, sampleRate: number, fftSize: number): number[] {
	const width = sampleRate / fftSize;
	return AXIS_HZ.map((hz, i) => {
		// Everything between this point and its neighbours, so no peak falls through a gap
		const low = i > 0 ? Math.sqrt(AXIS_HZ[i - 1] * hz) : hz;
		const high = i < AXIS_HZ.length - 1 ? Math.sqrt(AXIS_HZ[i + 1] * hz) : hz;
		const from = Math.min(bins.length - 1, Math.max(1, Math.floor(low / width)));
		const to = Math.min(bins.length - 1, Math.max(from, Math.floor(high / width)));
		let peak = -140;
		for (let bin = from; bin <= to; bin++) peak = Math.max(peak, bins[bin]);
		return peak + ANALYSER_WINDOW_DB + 3 * Math.log2(hz / 1000);
	});
}
