import { AXIS_HIGH, AXIS_HZ, AXIS_LOW } from '#lib/utils/rigResponse.js';

/** Kept clear under the curves for the frequency labels */
export const STRIP = 22;

const OCTAVES = Math.log(AXIS_HIGH / AXIS_LOW);

/** How the Rig page's display turns Hz and dB into places */
export class ScopePlot {
	/** The dB at the top and at the bottom of the curves' room */
	readonly top = 12;
	readonly bottom: number;
	readonly room: number;

	constructor(
		readonly width: number,
		readonly height: number,
		wide: boolean
	) {
		this.bottom = wide ? -36 : -12;
		this.room = Math.max(1, height - STRIP);
	}

	x(hz: number): number {
		return (this.width * Math.log(hz / AXIS_LOW)) / OCTAVES;
	}

	hz(x: number): number {
		return AXIS_LOW * Math.exp((x / Math.max(1, this.width)) * OCTAVES);
	}

	y(db: number): number {
		return (this.room * (this.top - db)) / (this.top - this.bottom);
	}

	get pixelsPerDb(): number {
		return this.room / (this.top - this.bottom);
	}

	/**
	 * A curve as an SVG path across the display. Values far under the floor are held just
	 * below it, so a cut's skirt doesn't run to minus infinity.
	 */
	line(db: readonly number[]): string {
		return AXIS_HZ.map((hz, i) => {
			const y = this.y(Math.max(db[i], this.bottom - 30));
			return `${i === 0 ? 'M' : 'L'}${this.x(hz).toFixed(1)} ${y.toFixed(1)}`;
		}).join('');
	}

	/** The same curve closed to a level, for filling */
	area(db: readonly number[], level: number): string {
		return `${this.line(db)}V${level.toFixed(1)}H0Z`;
	}
}
