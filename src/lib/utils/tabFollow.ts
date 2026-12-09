import type { AlphaTabApi, synth } from '@coderline/alphatab';
import type { TabSyncPoint } from '#lib/types/database.js';

/**
 * A tab that follows the recording. alphaTab's external-media mode takes its time from
 * outside: the waveform's player is the one transport, and alphaTab is only told where
 * the recording is, each frame. A sync map (bar → moment in the recording) lets it turn
 * that into a place in the score, at any speed, and through the waveform's loop.
 *
 * alphaTab also tries to drive the media: it pauses it and rewinds it when the score
 * ends, seeks it when sync points change, and seeks it when its own loop or range wraps.
 * The handler here ignores all of that. The one seek it lets through is a click on a
 * note, which moves the recording there.
 */

/** The recording's side, read through whichever mix is on the player at the time */
export interface RecordingClock {
	variantId: string;
	/** Seconds into the recording */
	getTime(): number;
	isPlaying(): boolean;
	getRate(): number;
	getDuration(): number;
	seekTo(seconds: number): void;
}

/** What a page gives a tab so it can follow the recording and keep its map */
export interface TabFollowSource {
	clock: () => RecordingClock | null;
	/** The map saved for this chart and a mix, if anyone's lined one up */
	mapFor: (audioId: string) => TabSyncPoint[] | null;
	save: (audioId: string, points: TabSyncPoint[]) => Promise<boolean>;
}

/** One time through one bar, in the order the song plays, repeats unrolled */
export interface BarPass {
	barIndex: number;
	occurrence: number;
	/** In MIDI ticks */
	start: number;
	end: number;
}

/** How long after a click on a note its seek is let through to the recording */
const CLICK_SEEK_MS = 400;

/** Where a map with nothing lined up starts: bar 1 at the top of the recording */
export const START_POINT: TabSyncPoint = {
	barIndex: 0,
	barPosition: 0,
	barOccurence: 0,
	millisecondOffset: 0
};

/** The bars as played, from alphaTab's tick lookup (which lists them in time order) */
export function barPasses(
	lookups: readonly { start: number; end: number; masterBar: { index: number } }[]
): BarPass[] {
	const seen = new Map<number, number>();
	return lookups.map((lookup) => {
		const occurrence = seen.get(lookup.masterBar.index) ?? 0;
		seen.set(lookup.masterBar.index, occurrence + 1);
		return { barIndex: lookup.masterBar.index, occurrence, start: lookup.start, end: lookup.end };
	});
}

/** The pass whose start is nearest a tick: the downbeat someone just tapped on */
export function nearestPass(passes: BarPass[], tick: number): number {
	let best = 0;
	for (let i = 0; i < passes.length; i++) {
		if (Math.abs(passes[i].start - tick) < Math.abs(passes[best].start - tick)) best = i;
	}
	return best;
}

function passIndex(passes: BarPass[], point: TabSyncPoint): number {
	return passes.findIndex(
		(pass) => pass.barIndex === point.barIndex && pass.occurrence === point.barOccurence
	);
}

/**
 * Pin a bar's downbeat to a moment in the recording. A map has to run forwards, so any
 * point that now disagrees (an earlier bar later in the recording, or a later bar
 * earlier) is dropped: the newest tap is the one that was listened to.
 */
export function pinPass(
	points: TabSyncPoint[],
	passes: BarPass[],
	index: number,
	ms: number
): TabSyncPoint[] {
	const pass = passes[index];
	if (!pass) return points;
	const kept = points.filter((point) => {
		const at = passIndex(passes, point);
		if (at < 0 || at === index) return false;
		return at < index ? point.millisecondOffset < ms : point.millisecondOffset > ms;
	});
	const pinned: TabSyncPoint = {
		barIndex: pass.barIndex,
		barPosition: 0,
		barOccurence: pass.occurrence,
		millisecondOffset: Math.max(0, Math.round(ms))
	};
	return [...kept, pinned].sort((a, b) => passIndex(passes, a) - passIndex(passes, b));
}

/** Shift the whole map, for a tab that's lined up but a touch early or late */
export function nudgePoints(points: TabSyncPoint[], deltaMs: number): TabSyncPoint[] {
	return points.map((point) => ({
		...point,
		millisecondOffset: Math.max(0, point.millisecondOffset + deltaMs)
	}));
}

type ExternalOutput = synth.IExternalMediaSynthOutput;

/**
 * Runs the follow: feeds alphaTab the recording's time every frame, keeps its speed
 * and play state in step, and stands between alphaTab and the recording.
 */
export class TabFollower {
	#api: AlphaTabApi;
	#source: TabFollowSource;
	#playing: synth.PlayerState;
	#raf = 0;
	#output: ExternalOutput | null = null;
	#lastMs = -1;
	/** NaN so the first frame always sets it: the tab's own speed may still be on alphaTab */
	#rate = Number.NaN;
	#variantId: string | null = null;
	#clickedAt = -Infinity;
	/** Where the recording was when the score ran out: past it, alphaTab is left alone */
	#finishedAt: number | null = null;
	#unsubscribe: (() => void)[] = [];
	/** Told when the player moves to another mix, whose map is its own */
	onvariant: ((variantId: string) => void) | null = null;

	constructor(
		api: AlphaTabApi,
		alphaTab: typeof import('@coderline/alphatab'),
		source: TabFollowSource
	) {
		this.#api = api;
		this.#source = source;
		this.#playing = alphaTab.synth.PlayerState.Playing;
	}

	/** The mix the recording's on, or null before the player has one */
	get variantId(): string | null {
		return this.#source.clock()?.variantId ?? null;
	}

	start() {
		const api = this.#api;
		// Its own loop and range seek the media; the waveform's loop is the one that counts
		api.isLooping = false;
		this.#attach();
		this.#unsubscribe.push(
			// alphaTab seeks when the button comes up, which on a slow click is a while later
			api.beatMouseDown.on(() => (this.#clickedAt = performance.now())),
			api.beatMouseUp.on(() => (this.#clickedAt = performance.now())),
			api.playerFinished.on(() => {
				this.#finishedAt = this.#lastMs;
				// alphaTab rewinds to the top when it finishes: leave the cursor on the last bar
				const last = api.tickCache?.masterBars.at(-1);
				if (last) queueMicrotask(() => (api.tickPosition = Math.max(0, last.end - 1)));
			}),
			// A drag-select would set a range, and alphaTab would seek the media to keep in it
			api.playbackRangeChanged.on((e) => {
				if (e.playbackRange) api.playbackRange = null;
			})
		);
		this.#raf = requestAnimationFrame(this.#frame);
	}

	stop() {
		cancelAnimationFrame(this.#raf);
		for (const off of this.#unsubscribe) off();
		this.#unsubscribe = [];
		if (this.#output) this.#output.handler = undefined;
		this.#output = null;
	}

	/** After the sync points change: past the end is somewhere else now */
	resync() {
		this.#finishedAt = null;
		this.#lastMs = -1;
	}

	/** The output belongs to the player, which alphaTab replaces when its mode changes */
	#attach() {
		const output = (this.#api.player?.output ?? null) as ExternalOutput | null;
		if (!output || output === this.#output) return;
		if (!('updatePosition' in output)) return;
		this.#output = output;
		const source = this.#source;
		output.handler = {
			get backingTrackDuration() {
				return (source.clock()?.getDuration() ?? 0) * 1000;
			},
			playbackRate: 1,
			masterVolume: 1,
			play: () => {},
			pause: () => {},
			seekTo: (ms: number) => {
				// Only a click on a note moves the recording
				if (performance.now() - this.#clickedAt > CLICK_SEEK_MS) {
					// Refused: put alphaTab back where the recording is on the next frame,
					// paused or not, rather than leave the two disagreeing
					this.#lastMs = -1;
					return;
				}
				this.#clickedAt = -Infinity;
				source.clock()?.seekTo(ms / 1000);
			}
		};
	}

	#frame = () => {
		this.#raf = requestAnimationFrame(this.#frame);
		this.#attach();
		const output = this.#output;
		const clock = this.#source.clock();
		if (!output || !clock) return;
		const api = this.#api;

		// Another mix, another map: the page puts its points in before the next frame
		if (clock.variantId !== this.#variantId) {
			this.#variantId = clock.variantId;
			this.onvariant?.(clock.variantId);
		}

		const rate = clock.getRate();
		if (rate !== this.#rate) {
			this.#rate = rate;
			api.playbackSpeed = rate;
		}

		const ms = clock.getTime() * 1000;
		if (this.#finishedAt !== null) {
			// Back inside the score (the loop wrapped, or someone went back): follow again
			if (ms >= this.#finishedAt - 50) return;
			this.#finishedAt = null;
		}

		const want = clock.isPlaying();
		const is = api.playerState === this.#playing;
		// Playing, alphaTab animates the cursor between beats; paused, it steps
		if (want && !is) api.play();
		else if (!want && is) api.pause();
		if (ms !== this.#lastMs || want) {
			this.#lastMs = ms;
			output.updatePosition(ms);
		}
	};
}
