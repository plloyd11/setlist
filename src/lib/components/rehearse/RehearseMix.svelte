<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Knob from '#lib/components/ui/Knob.svelte';
	import { microLabel, panel } from '#lib/components/practice/practiceStyles.js';
	import { rig } from '#lib/utils/rig.svelte.js';
	import { formatLevel, meterPercent } from '#lib/utils/rigFormat.js';

	/**
	 * The set against your rig. Track is how loud the songs play here. Rig is the rig's own
	 * output level, the same Level as on the practice screens, so a change carries between
	 * them. It counts as a rig panel, so the floating "Rig on" chip steps aside while it's here.
	 */
	let { volume, onvolume }: { volume: number; onvolume: (volume: number) => void } = $props();

	onMount(() => {
		rig.init();
		rig.panels += 1;
		return () => {
			rig.panels -= 1;
		};
	});

	// Choosing an input belongs to the Rig page; here it only goes on and off
	let ready = $derived(rig.ready && rig.supported && !!rig.settings.deviceId);
	let rigHref = $derived(`/rig?from=${encodeURIComponent(page.url.pathname)}`);
</script>

<section aria-label="Mix" class="{panel} px-4 py-3">
	<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
		<h2 class={microLabel}>Mix</h2>
		<Knob value={volume} step={0.01} label="Track" format={formatLevel} onchange={onvolume} />
		<Knob
			value={rig.setup.level}
			step={0.01}
			label="Rig"
			format={formatLevel}
			onchange={(level) => rig.setLevel(level)}
		/>

		<div class="flex min-w-0 flex-1 basis-48 flex-col gap-2">
			{#if ready}
				<div class="flex items-center gap-3">
					<button
						type="button"
						onclick={() => rig.toggle()}
						aria-pressed={rig.monitoring}
						disabled={rig.busy}
						class="focus-live flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors duration-150 disabled:opacity-50 {rig.monitoring
							? 'border-neon-600 text-surface-900 dark:border-neon-400 dark:text-surface-100'
							: 'border-accent-300 bg-accent-100 text-accent-800 hover:bg-accent-200 dark:border-accent-600 dark:bg-accent-800/50 dark:text-accent-200 dark:hover:bg-accent-800'}"
					>
						<span
							class="h-2 w-2 rounded-full {rig.monitoring
								? 'bg-neon-600 shadow-glow-neon dark:bg-neon-400'
								: 'bg-surface-400 dark:bg-surface-500'}"
							aria-hidden="true"
						></span>
						Monitor
					</button>
					<a
						href={rigHref}
						class="focus-live hit-44 rounded-sm text-xs font-medium text-accent-700 underline underline-offset-2 dark:text-accent-300"
					>
						Open rig
					</a>
				</div>
				<!-- What the rig sends to the headphones, lit only while it's live -->
				<div
					class="h-1.5 overflow-hidden rounded-sm bg-surface-200 dark:bg-surface-700"
					aria-hidden="true"
					data-testid="rehearse-rig-meter"
				>
					<div
						class="h-full {rig.limiting ? 'bg-danger-500' : 'bg-neon-600 dark:bg-neon-400'}"
						style="width: {rig.monitoring ? meterPercent(rig.outDb) : 0}%"
					></div>
				</div>
			{:else if rig.ready && rig.supported}
				<p class="text-sm text-surface-600 dark:text-surface-300">
					Play along through your amp or a NAM model.
					<a
						href={rigHref}
						class="focus-live hit-44 rounded-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-300"
					>
						Set up the rig
					</a>
				</p>
			{/if}
		</div>
	</div>
	{#if rig.error}
		<p role="alert" class="mt-2 text-sm text-danger-700 dark:text-danger-300">{rig.error}</p>
	{/if}
</section>
