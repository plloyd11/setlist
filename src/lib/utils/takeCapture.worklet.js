// @ts-nocheck
/**
 * Runs on the audio thread: hands what it hears to the page, a block at a time, for
 * the recorder (recorder.svelte.ts). The node is set to one channel, so whatever
 * comes in has been mixed to mono by the time it gets here.
 *
 * Plain JS on purpose. It's loaded by URL into the worklet's own scope, so it can't
 * import anything and nothing here is bundled or transpiled.
 */

/** About 43 ms at 48 kHz: often enough for a meter, rare enough not to flood the page */
const BLOCK_FRAMES = 2048;

class TakeCapture extends AudioWorkletProcessor {
	constructor() {
		super();
		this.block = new Float32Array(BLOCK_FRAMES);
		this.filled = 0;
		this.done = false;
		this.port.onmessage = (event) => {
			if (event.data !== 'finish') return;
			// What's left of the last block, then word that there's no more
			this.send();
			this.done = true;
			this.port.postMessage({ type: 'finished' });
		};
	}

	send() {
		if (this.filled === 0) return;
		const samples = this.block.slice(0, this.filled);
		this.port.postMessage({ type: 'block', samples }, [samples.buffer]);
		this.filled = 0;
	}

	process(inputs) {
		if (this.done) return false;
		const channel = inputs[0]?.[0];
		// Nothing connected yet, or the source has gone quiet: no frames to keep
		if (!channel) return true;
		let offset = 0;
		while (offset < channel.length) {
			const count = Math.min(channel.length - offset, BLOCK_FRAMES - this.filled);
			this.block.set(channel.subarray(offset, offset + count), this.filled);
			this.filled += count;
			offset += count;
			if (this.filled === BLOCK_FRAMES) this.send();
		}
		return true;
	}
}

registerProcessor('take-capture', TakeCapture);
