<script lang="ts">
	import Digits from '#lib/components/ui/Digits.svelte';
	import { recorder } from '#lib/utils/recorder.svelte.js';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { formatSampleRate } from '#lib/utils/rigFormat.js';

	/** The line along the foot of the rig's window: where things stand, and its readings */
	let nam = $derived(rig.settings.mode === 'nam');
	let model = $derived(rig.models.some((file) => file.id === rig.settings.modelId));
	let pedal = $derived(rig.models.some((file) => file.id === rig.settings.pedalId));
	let cab = $derived(!!rig.setup.irId || !!rig.setup.irId2);

	let status = $derived.by(() => {
		if (!rig.settings.deviceId) return 'Choose an input to get going.';
		if (rig.busy) return 'Starting up…';
		if (!rig.monitoring) {
			return nam && !model
				? 'Pick an amp model, then switch the rig on.'
				: 'Ready. Switch the rig on and play.';
		}
		if (rig.tunerOn) return 'Tuning. Your headphones are muted.';
		if (nam && rig.modelLoading) return 'Live. Loading the model…';
		if (nam && rig.pedalLoading) return 'Live. Loading the pedal…';
		if (nam && !model) {
			return pedal && rig.settings.pedalOn
				? 'Live, through the pedal with no amp model.'
				: "Live, with no amp model: that's your guitar dry.";
		}
		if (!nam && !cab) return 'Live, with no cab IR: a line out sounds harsh without one.';
		return 'Live.';
	});
</script>

<footer
	class="flex min-h-7 flex-wrap items-center gap-x-5 gap-y-1 border-t border-black/70 bg-fab-chrome px-3.5 py-1.5 text-xs"
>
	<p class="flex items-center gap-2" aria-live="polite">
		<span
			class="h-1.5 w-1.5 shrink-0 rounded-full {rig.monitoring
				? 'bg-fab-yellow shadow-[0_0_8px_var(--color-fab-yellow)]'
				: 'bg-white/20'}"
			aria-hidden="true"
		></span>
		<span data-testid="rig-status">{status}</span>
	</p>
	{#if rig.monitoring && rig.setup.gateOn && rig.gateShut}
		<span class="text-fab-green" data-testid="rig-gate-shut">Gate shut</span>
	{/if}
	<!-- What Record is up to: it keeps the finished sound, before the headphone level -->
	<p class="text-fab-soft" aria-live="polite" data-testid="rig-take">
		{#if recorder.error}
			<span class="text-fab-red">{recorder.error}</span>
		{:else if recorder.note}
			{recorder.note}
		{:else if recorder.recording}
			Recording what you hear, amp and cab included.
		{:else if recorder.last}
			Kept as {recorder.last.name}.
			<a
				href="/ideas"
				class="focus-live rounded-sm font-medium text-fab-teal underline underline-offset-2"
				>Open Ideas</a
			>
		{/if}
	</p>
	<dl class="ml-auto flex flex-wrap gap-x-4 text-fab-soft">
		{#if rig.latencyMs !== null}
			<div
				class="flex gap-1"
				title="What the browser reports. The real round trip is a little longer."
			>
				<dt class="text-fab-muted">Latency:</dt>
				<dd data-testid="rig-latency"><Digits value={String(Math.round(rig.latencyMs))} /> ms</dd>
			</div>
		{/if}
		{#if rig.sampleRate}
			<div class="flex gap-1">
				<dt class="text-fab-muted">Rate:</dt>
				<dd data-testid="rig-rate">{formatSampleRate(rig.sampleRate)}</dd>
			</div>
		{/if}
		<div class="flex gap-1">
			<dt class="text-fab-muted">Buffer:</dt>
			<dd>{rig.settings.buffer === 'smallest' ? 'Smallest' : 'Normal'}</dd>
		</div>
	</dl>
</footer>
