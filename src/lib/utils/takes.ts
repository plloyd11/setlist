/**
 * A take is one recording, kept in this browser until it's sent to a band: mono
 * 16-bit PCM plus a little about it. These are the rules for turning what the
 * recorder heard into one, and a take into a file. All pure, so nothing here knows
 * about the audio graph or IndexedDB (recorder.svelte.ts, takeStore.ts).
 */

import { peaksOf } from './audio.js';

export type TakeSource = 'rig' | 'mic';

/** Where a take has been sent, so the list can say so and link to it */
export interface TakeSend {
	bandId: string;
	bandName: string;
	trackId: string;
	/** Sent as a riff on that demo, not as a demo of its own */
	riffId?: string;
	demoTitle?: string;
	at: number;
}

export interface Take {
	id: string;
	/** The account that recorded it: a shared browser only shows you your own */
	owner: string;
	name: string;
	createdAt: number;
	sampleRate: number;
	frames: number;
	source: TakeSource;
	/** What it was recorded through: a saved rig's name, the mode, or the mic */
	sourceLabel: string;
	/** For drawing the waveform without reading the audio */
	peaks: number[] | null;
	/**
	 * The part selected to keep, in seconds, remembered until it's cropped. Older
	 * takes kept it as a trim for the sent copy; now only a crop changes what's sent.
	 */
	trim: TakeRange | null;
	sent: TakeSend[];
}

export interface TakeRange {
	start: number;
	end: number;
}

/** Ten minutes is a long idea, and about 58 MB of PCM at 48 kHz */
export const MAX_TAKE_SECONDS = 600;
/** Shorter than this is a slip of the finger, not a take */
export const MIN_TAKE_SECONDS = 0.5;
/** The shortest part that can be kept */
export const MIN_TRIM_SECONDS = 0.5;

/** Loud enough to listen to beside a demo, with a little room under full scale */
const TARGET_PEAK = 0.891; // -1 dBFS
/** Past this a "take" is a noise floor, and making it loud helps nobody */
const MAX_GAIN = 31.6; // +30 dB

export function takeSeconds(take: Pick<Take, 'frames' | 'sampleRate'>): number {
	return take.sampleRate > 0 ? take.frames / take.sampleRate : 0;
}

export function joinBlocks(blocks: Float32Array[], frames: number): Float32Array {
	const joined = new Float32Array(frames);
	let offset = 0;
	for (const block of blocks) {
		if (offset >= frames) break;
		const part = offset + block.length > frames ? block.subarray(0, frames - offset) : block;
		joined.set(part, offset);
		offset += part.length;
	}
	return joined;
}

export function peakOf(samples: Float32Array): number {
	let peak = 0;
	for (let i = 0; i < samples.length; i++) {
		const abs = Math.abs(samples[i]);
		if (abs > peak) peak = abs;
	}
	return peak;
}

/**
 * The gain that brings a take's loudest moment to just under full scale. A take off
 * the rig is taken before the headphone level, and a phone mic with its processing
 * off is quiet, so neither arrives at a sensible level on its own.
 */
export function normalizeGain(peak: number): number {
	if (!(peak > 0)) return 1;
	return Math.min(TARGET_PEAK / peak, MAX_GAIN);
}

export function toPcm16(samples: Float32Array, gain = 1): Int16Array<ArrayBuffer> {
	const pcm = new Int16Array(samples.length);
	for (let i = 0; i < samples.length; i++) {
		const value = Math.max(-1, Math.min(1, samples[i] * gain));
		pcm[i] = value < 0 ? value * 0x8000 : value * 0x7fff;
	}
	return pcm;
}

/**
 * A trim that fits the take: inside it, in order, and long enough to be worth
 * keeping. Null when it's the whole take anyway.
 */
export function clampTrim(range: TakeRange | null, seconds: number): TakeRange | null {
	if (!range || !(seconds > 0)) return null;
	const length = Math.min(seconds, MIN_TRIM_SECONDS);
	let start = Math.max(0, Math.min(range.start, seconds - length));
	let end = Math.max(start + length, Math.min(range.end, seconds));
	if (end > seconds) {
		end = seconds;
		start = Math.max(0, end - length);
	}
	// Within a hundredth of both ends: that's all of it
	if (start < 0.01 && seconds - end < 0.01) return null;
	return { start, end };
}

/**
 * A take cut down to `range`: the audio between its ends, brought back up to the
 * level a take is kept at. Cutting away a loud strum would otherwise leave a quiet
 * riff. Null when what's left would be shorter than a take can be.
 */
export function cropTake(
	pcm: Int16Array,
	sampleRate: number,
	range: TakeRange
): { pcm: Int16Array<ArrayBuffer>; frames: number; peaks: number[] | null } | null {
	const from = Math.max(0, Math.min(pcm.length, Math.round(range.start * sampleRate)));
	const to = Math.max(from, Math.min(pcm.length, Math.round(range.end * sampleRate)));
	if ((to - from) / sampleRate < MIN_TRIM_SECONDS - 0.001) return null;
	const samples = new Float32Array(to - from);
	for (let i = 0; i < samples.length; i++) {
		const value = pcm[from + i];
		samples[i] = value < 0 ? value / 0x8000 : value / 0x7fff;
	}
	return {
		pcm: toPcm16(samples, normalizeGain(peakOf(samples))),
		frames: samples.length,
		peaks: peaksOf(samples)
	};
}

/** Mono 16-bit WAV, of the whole take or the part between `range`'s ends */
export function wavBlob(pcm: Int16Array, sampleRate: number, range: TakeRange | null = null): Blob {
	const from = range ? Math.max(0, Math.round(range.start * sampleRate)) : 0;
	const to = range ? Math.min(pcm.length, Math.round(range.end * sampleRate)) : pcm.length;
	const part = pcm.subarray(from, Math.max(from, to));
	const dataBytes = part.length * 2;

	const header = new DataView(new ArrayBuffer(44));
	const text = (offset: number, value: string) => {
		for (let i = 0; i < value.length; i++) header.setUint8(offset + i, value.charCodeAt(i));
	};
	text(0, 'RIFF');
	header.setUint32(4, 36 + dataBytes, true);
	text(8, 'WAVE');
	text(12, 'fmt ');
	header.setUint32(16, 16, true); // fmt chunk size
	header.setUint16(20, 1, true); // PCM
	header.setUint16(22, 1, true); // mono
	header.setUint32(24, sampleRate, true);
	header.setUint32(28, sampleRate * 2, true); // bytes a second
	header.setUint16(32, 2, true); // bytes a frame
	header.setUint16(34, 16, true); // bits a sample
	text(36, 'data');
	header.setUint32(40, dataBytes, true);

	// WAV is little-endian, and so is every machine this runs on
	const data = new Uint8Array(part.buffer as ArrayBuffer, part.byteOffset, dataBytes);
	return new Blob([header.buffer as ArrayBuffer, data], { type: 'audio/wav' });
}

/** "Idea 4", one past the highest "Idea N" there is, so a removed take's name isn't reused */
export function nextTakeName(names: string[]): string {
	let highest = 0;
	for (const name of names) {
		const match = /^Idea (\d+)$/.exec(name.trim());
		if (match) highest = Math.max(highest, Number(match[1]));
	}
	return `Idea ${highest + 1}`;
}

/** A take's name as a file name: nothing a file system or a storage path would choke on */
export function takeFileName(name: string): string {
	const safe = name
		.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
	return `${safe || 'Idea'}.wav`;
}
