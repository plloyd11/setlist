<script lang="ts">
	import { onMount } from 'svelte';
	import { secondaryButton } from '#lib/components/practice/practiceStyles.js';
	import { footswitch } from '#lib/stores/footswitch.svelte.js';
	import { FOOT_ACTIONS, describeBinding, type FootAction } from '#lib/utils/footswitch.js';

	/**
	 * Binding a page turner or a MIDI pedal. Learn waits for the next key or MIDI message;
	 * the lamp lights on every bound press, so a pedal can be tested here. It's all kept
	 * in this browser, like the rig: a pedal belongs to the machine it's plugged into.
	 */

	// Leaving the page half way through learning shouldn't leave the next key captured
	onMount(() => () => footswitch.cancelLearning());

	let lit = $state(false);
	$effect(() => {
		if (!footswitch.heard) return;
		lit = true;
		const timer = setTimeout(() => (lit = false), 400);
		return () => clearTimeout(timer);
	});

	const labelFor = (action: FootAction) =>
		FOOT_ACTIONS.find((entry) => entry.action === action)?.label ?? action;

	let midiNote = $derived.by(() => {
		switch (footswitch.midi) {
			case 'asking':
				return 'Asking the browser for MIDI access…';
			case 'on':
				return footswitch.midiInputs.length > 0
					? `MIDI: ${footswitch.midiInputs.join(', ')}`
					: 'MIDI is on. Plug a pedal in and it’s picked up.';
			case 'blocked':
				return 'MIDI access is blocked for this site. Page turners still work.';
			case 'unsupported':
				return 'This browser can’t use MIDI pedals. Page turners still work.';
			default:
				return 'A page turner works as it is. A MIDI pedal needs the browser’s say-so first.';
		}
	});

	const rowButton =
		'focus-live min-h-9 shrink-0 rounded-md px-2.5 text-sm font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:text-surface-200 dark:hover:bg-surface-800';
</script>

<section id="footswitch" aria-labelledby="footswitch-heading" class="scroll-mt-6">
	<h2 id="footswitch-heading" class="font-display text-lg text-surface-900 dark:text-surface-100">
		Footswitch
	</h2>
	<div
		class="mt-3 rounded-xl border border-surface-200 bg-surface-50 p-4 dark:border-surface-800 dark:bg-surface-900"
	>
		<p class="text-sm text-surface-600 dark:text-surface-300">
			A page turner or a MIDI pedal can run a practice screen, so your hands stay on the guitar.
			Press Learn, then the pedal. The tuner, NAM pedal and rig monitor answer on any page.
		</p>

		<ul class="mt-3 divide-y divide-surface-200 dark:divide-surface-800">
			{#each FOOT_ACTIONS as entry (entry.action)}
				{@const learning = footswitch.learning === entry.action}
				{@const binding = footswitch.bindings[entry.action]}
				<li class="flex min-h-12 items-center gap-2 py-1.5">
					<span class="min-w-0 flex-1 text-sm font-medium text-surface-800 dark:text-surface-100">
						{entry.label}
					</span>
					<span
						data-testid="footswitch-{entry.action}"
						class="text-right text-sm {learning
							? 'font-medium text-accent-700 dark:text-accent-300'
							: binding
								? 'text-surface-700 dark:text-surface-200'
								: 'text-surface-500 dark:text-surface-300'}"
					>
						{learning ? 'Press the pedal…' : describeBinding(binding)}
					</span>
					{#if learning}
						<button
							type="button"
							class={rowButton}
							aria-label="Stop learning {entry.label}"
							onclick={() => footswitch.cancelLearning()}
						>
							Cancel
						</button>
					{:else}
						<button
							type="button"
							class={rowButton}
							aria-label="Learn {entry.label}"
							onclick={() => footswitch.learn(entry.action)}
						>
							Learn
						</button>
						{#if binding}
							<button
								type="button"
								class={rowButton}
								aria-label="Clear {entry.label}"
								onclick={() => footswitch.clear(entry.action)}
							>
								Clear
							</button>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>

		<p class="sr-only" aria-live="polite">
			{footswitch.learning
				? `Press the pedal for ${labelFor(footswitch.learning)}. Escape cancels.`
				: ''}
		</p>

		<div
			class="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-surface-200 pt-3 dark:border-surface-800"
		>
			<p class="flex items-center gap-2 text-sm text-surface-600 dark:text-surface-300">
				<span
					class="h-2.5 w-2.5 shrink-0 rounded-full transition-colors duration-100 {lit
						? 'bg-accent-500 shadow-glow-accent dark:bg-accent-hot'
						: 'bg-surface-300 dark:bg-surface-600'}"
					aria-hidden="true"
				></span>
				<span data-testid="footswitch-heard">
					{footswitch.heard
						? `Heard: ${labelFor(footswitch.heard.action)}`
						: 'Press a bound pedal to test it'}
				</span>
			</p>
			<button type="button" class={secondaryButton} onclick={() => footswitch.resetToDefaults()}>
				Reset to defaults
			</button>
		</div>
		<div class="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
			<p class="text-xs text-surface-500 dark:text-surface-300">{midiNote}</p>
			{#if footswitch.midi === 'off' || footswitch.midi === 'blocked'}
				<!-- Asked for only here, so binding a page turner never brings up a MIDI prompt -->
				<button type="button" class={rowButton} onclick={() => void footswitch.enableMidi(true)}>
					Use a MIDI pedal
				</button>
			{/if}
		</div>
	</div>
</section>
