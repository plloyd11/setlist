import { HIGH_CUT, LOW_CUT, rig } from '#lib/utils/rig.svelte.js';
import {
	CUT_Q,
	dbToTone,
	TONE_BANDS,
	TONE_FILTERS,
	toneToDb,
	type Filter,
	type ToneBand
} from '#lib/utils/rigResponse.js';
import { formatDb, formatHighCut, formatLowCut } from '#lib/utils/rigFormat.js';

/**
 * What can be taken hold of on the Rig page's display: the two filters (in the
 * code, the cuts: a high pass is a low cut), and the amp's five tone bands. In the order they sit across the range of hearing.
 */
export type ScopeBand = ToneBand | 'lowCut' | 'highCut';

export const BANDS: Record<ScopeBand, { title: string; shape: string; color: string }> = {
	lowCut: {
		title: 'High pass',
		shape: 'Cuts lows, 12 dB/oct',
		color: 'var(--color-fab-low-cut)'
	},
	depth: { title: 'Depth', shape: 'Bell', color: 'var(--color-fab-depth)' },
	bass: { title: 'Bass', shape: 'Low shelf', color: 'var(--color-fab-bass)' },
	mid: { title: 'Mid', shape: 'Bell', color: 'var(--color-fab-mid)' },
	treble: { title: 'Treble', shape: 'High shelf', color: 'var(--color-fab-treble)' },
	presence: { title: 'Presence', shape: 'Bell', color: 'var(--color-fab-presence)' },
	highCut: {
		title: 'Low pass',
		shape: 'Cuts highs, 12 dB/oct',
		color: 'var(--color-fab-orange)'
	}
};
const ORDER = Object.keys(BANDS) as ScopeBand[];

/** How far a tone band turns, in dB either way */
export const BAND_DB = 10;

export function isCut(band: ScopeBand): band is 'lowCut' | 'highCut' {
	return band === 'lowCut' || band === 'highCut';
}

/** The bands the mode has: a real amp brings its own tone stack, so it only gets the filters */
export function bandsFor(nam: boolean): ScopeBand[] {
	return nam ? ORDER : ORDER.filter(isCut);
}

export function bandHz(band: ScopeBand): number {
	return isCut(band) ? rig.setup[band] : TONE_FILTERS[band].hz;
}

/** A tone band's gain in dB; a cut has none */
export function bandDb(band: ScopeBand): number {
	return isCut(band) ? 0 : toneToDb(rig.setup.tone[TONE_BANDS.indexOf(band)]);
}

export function setBandDb(band: ToneBand, db: number) {
	rig.setTone(band, dbToTone(Math.round(db * 10) / 10));
}

/** Near the end of its travel a cut is off, so it can be put there without aiming */
export function setCutHz(band: 'lowCut' | 'highCut', hz: number) {
	if (band === 'lowCut') {
		const clean = Math.min(LOW_CUT.max, Math.round(hz));
		rig.setLowCut(clean <= LOW_CUT.min ? LOW_CUT.min : clean);
	} else {
		const clean = Math.max(HIGH_CUT.min, Math.round(hz / 50) * 50);
		rig.setHighCut(clean > 19_900 ? HIGH_CUT.max : clean);
	}
}

/** Flat, or off */
export function resetBand(band: ScopeBand) {
	if (band === 'lowCut') rig.setLowCut(LOW_CUT.min);
	else if (band === 'highCut') rig.setHighCut(HIGH_CUT.max);
	else setBandDb(band, 0);
}

/** Whether a band is doing anything to the sound */
export function bandActive(band: ScopeBand): boolean {
	if (band === 'lowCut') return rig.setup.lowCut > LOW_CUT.min;
	if (band === 'highCut') return rig.setup.highCut < HIGH_CUT.max;
	return rig.setup.toneOn && Math.abs(bandDb(band)) > 0.05;
}

export function bandReadout(band: ScopeBand): string {
	if (band === 'lowCut') return formatLowCut(rig.setup.lowCut);
	if (band === 'highCut') return formatHighCut(rig.setup.highCut);
	return formatDb(bandDb(band));
}

/** The filter the chain runs for a band, for working out its curve */
export function bandFilter(band: ScopeBand): Filter {
	if (band === 'lowCut') return { kind: 'highpass', hz: rig.setup.lowCut, q: CUT_Q, db: 0 };
	if (band === 'highCut') return { kind: 'lowpass', hz: rig.setup.highCut, q: CUT_Q, db: 0 };
	return { ...TONE_FILTERS[band], db: bandDb(band) };
}
