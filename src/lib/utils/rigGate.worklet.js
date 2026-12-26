// @ts-nocheck
/**
 * The rig's noise gate, on the audio thread (rig.svelte.ts). It listens to the guitar
 * (its second input) and acts on the sound after the amp (its first), so it shuts off
 * the amp's hiss along with the guitar's hum. Both arrive in the same block, so it adds
 * no delay.
 *
 * Plain JS on purpose, like takeCapture.worklet.js: it's loaded by URL into the
 * worklet's own scope, so it can't import anything.
 */

/** Shuts this far under where it opens, so a note dying away isn't chopped */
const HYSTERESIS_DB = 6;
const HOLD_SECONDS = 0.06;
const OPEN_SECONDS = 0.002;
const SHUT_SECONDS = 0.09;
const FOLLOW_SECONDS = 0.01;

class RigGate extends AudioWorkletProcessor {
	constructor() {
		super();
		/** Where it opens, in dBFS, or null for off */
		this.threshold = null;
		this.envelope = 0;
		this.gain = 1;
		this.held = 0;
		this.open = true;
		this.reported = false;
		this.port.onmessage = (event) => {
			this.threshold = event.data;
		};
	}

	process(inputs, outputs) {
		const sound = inputs[0];
		const key = inputs[1]?.[0];
		const out = outputs[0];
		const frames = out[0].length;
		const on = this.threshold !== null;
		const opensAt = on ? Math.pow(10, this.threshold / 20) : 0;
		const shutsAt = on ? Math.pow(10, (this.threshold - HYSTERESIS_DB) / 20) : 0;
		const follow = Math.exp(-1 / (FOLLOW_SECONDS * sampleRate));
		const up = 1 / (OPEN_SECONDS * sampleRate);
		const down = 1 / (SHUT_SECONDS * sampleRate);

		for (let i = 0; i < frames; i++) {
			if (on) {
				const size = key ? Math.abs(key[i]) : 0;
				this.envelope = size > this.envelope ? size : follow * this.envelope + (1 - follow) * size;
				if (this.envelope >= opensAt) {
					this.open = true;
					this.held = HOLD_SECONDS * sampleRate;
				} else if (this.open && this.envelope < shutsAt && --this.held <= 0) {
					this.open = false;
				}
			} else {
				this.open = true;
			}
			this.gain = this.open ? Math.min(1, this.gain + up) : Math.max(0, this.gain - down);
			for (let channel = 0; channel < out.length; channel++) {
				const from = sound[channel] ?? sound[0];
				out[channel][i] = from ? from[i] * this.gain : 0;
			}
		}

		if (this.reported === this.open) {
			this.reported = !this.open;
			this.port.postMessage(this.reported);
		}
		return true;
	}
}

registerProcessor('rig-gate', RigGate);
