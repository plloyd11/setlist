<script lang="ts">
	import RecordControl from '#lib/components/ideas/RecordControl.svelte';
	import { rig, type RigBuffer, type RigMode, type RigPreset } from '#lib/utils/rig.svelte.js';
	import { MODE_LABELS } from '#lib/utils/rigFormat.js';
	import { fabIcon, fabPill, fabPillIdle, fabSelect } from './fab.js';
	import RigPopover from './RigPopover.svelte';
	import RigPresets from './RigPresets.svelte';
	import TunerSwitch from './TunerSwitch.svelte';

	/**
	 * The bar across the top of the rig's window: its power switch and what's plugged in,
	 * the saved rigs in the middle, then Record, the tuner, the input and the library.
	 */
	let { owner, onremove }: { owner: string; onremove: (preset: RigPreset) => void } = $props();

	const uid = $props.id();
	const MODES: RigMode[] = ['amp', 'nam'];
	const BLURBS: Record<RigMode, string> = {
		amp: "Your head into its load box, and the load box's line out into the interface. The cab IR does the speaker's job.",
		nam: "Your guitar straight into the interface. The amp model does the amp's job, and the cab IR the speaker's."
	};

	let active = $derived(rig.presets.find((preset) => preset.id === rig.activePresetId));
	let device = $derived(rig.devices.find((item) => item.id === rig.settings.deviceId));
	let inputName = $derived(
		device ? `${device.label || 'Unnamed input'}, in ${rig.setup.channel + 1}` : 'Choose an input'
	);
</script>

{#snippet chevron(path: string, size = 'h-3 w-3')}
	<svg
		class="{size} shrink-0"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="3"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<path d={path} />
	</svg>
{/snippet}

<header
	class="flex flex-wrap items-center gap-2.5 border-b border-black/70 bg-linear-to-b from-fab-high to-fab-chrome px-3 py-2.5"
>
	<div class="flex items-center gap-2.5 @5xl:flex-1">
		<button
			type="button"
			aria-label="Monitor"
			aria-pressed={rig.monitoring}
			title={rig.monitoring ? 'Switch the rig off' : 'Switch the rig on'}
			disabled={!rig.settings.deviceId || rig.busy}
			onclick={() => rig.toggle()}
			class="{rig.monitoring
				? 'focus-live flex shrink-0 items-center justify-center rounded-full border border-fab-yellow/70 bg-fab-yellow/15 text-fab-yellow shadow-[0_0_12px_rgba(244,207,58,0.4)] disabled:opacity-40'
				: fabIcon} h-7.5 w-7.5"
		>
			<svg
				class="h-4 w-4"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.4"
				stroke-linecap="round"
				aria-hidden="true"
			>
				<path d="M12 3v9M18.4 6.6a9 9 0 1 1-12.8 0" />
			</svg>
		</button>
		<!-- Each side keeps its own input, gains and IRs, so a swap is one press -->
		<div
			class="flex gap-0.5 rounded-full border border-white/8 bg-black/35 p-0.5"
			role="group"
			aria-label="What's plugged in"
		>
			{#each MODES as mode (mode)}
				{@const on = rig.settings.mode === mode}
				<button
					type="button"
					aria-pressed={on}
					title={BLURBS[mode]}
					onclick={() => rig.setMode(mode)}
					class="focus-live h-6 rounded-full px-3 text-xs whitespace-nowrap transition-colors duration-150 {on
						? 'bg-fab-yellow font-bold text-fab-void'
						: 'font-medium text-fab-soft hover:text-fab-text'}"
				>
					{MODE_LABELS[mode]}
				</button>
			{/each}
		</div>
	</div>

	<div
		class="order-last flex w-full min-w-0 items-center justify-center gap-1.5 @5xl:order-none @5xl:w-auto"
	>
		<button
			type="button"
			class="{fabIcon} h-6 w-6"
			aria-label="Previous saved rig"
			title="Previous saved rig"
			disabled={rig.presets.length === 0}
			onclick={() => rig.stepPreset(-1)}
		>
			{@render chevron('m15 18-6-6 6-6')}
		</button>
		<button
			type="button"
			popovertarget="{uid}-presets"
			aria-label="Saved rigs: {active?.name ?? 'Unsaved rig'}"
			title="Saved rigs. Each one keeps a mode's whole setup."
			class="focus-live flex h-7 min-w-28 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors duration-150 hover:bg-white/8 {active
				? 'text-fab-text'
				: 'text-fab-soft'}"
		>
			<span class="max-w-48 truncate">{active?.name ?? 'Unsaved rig'}</span>
			{@render chevron('m6 9 6 6 6-6', 'h-2.5 w-2.5')}
		</button>
		<button
			type="button"
			class="{fabIcon} h-6 w-6"
			aria-label="Next saved rig"
			title="Next saved rig"
			disabled={rig.presets.length === 0}
			onclick={() => rig.stepPreset(1)}
		>
			{@render chevron('m9 18 6-6-6-6')}
		</button>
	</div>
	<RigPopover id="{uid}-presets" label="Saved rigs menu" width={400} align="center">
		<RigPresets {onremove} />
	</RigPopover>

	<div class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 @5xl:flex-1">
		<RecordControl pill source="rig" {owner} disabled={!rig.monitoring || !owner} />
		<TunerSwitch pill disabled={!rig.settings.deviceId} />
		<button
			type="button"
			popovertarget="{uid}-input"
			aria-label={device ? `Input: ${inputName}` : inputName}
			title="Which input the rig plays, and how small its buffer is"
			class="{fabPill} {device
				? fabPillIdle
				: 'border-fab-yellow/60 bg-fab-yellow/10 text-fab-yellow'}"
		>
			<svg
				class="h-3.5 w-3.5 shrink-0"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M12 2v5M9.5 7h5v4h-5zM8 11h8v6a4 4 0 0 1-8 0zM12 21v1" />
			</svg>
			<span class="max-w-22 truncate @md:max-w-44">{inputName}</span>
			{@render chevron('m6 9 6 6 6-6', 'h-2.5 w-2.5')}
		</button>
		<a
			href="#rig-library"
			class="{fabIcon} hit-44 h-7 w-7"
			aria-label="Library: models and IRs"
			title="Your models and IRs, under the rig"
		>
			<svg
				class="h-3.5 w-3.5"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18"
				/>
			</svg>
		</a>
	</div>
	<RigPopover id="{uid}-input" label="Input settings" width={340} align="end">
		<div class="space-y-3">
			<label class="block text-sm font-medium">
				Input
				<select
					class="{fabSelect} mt-1"
					value={rig.settings.deviceId ?? ''}
					disabled={rig.busy}
					onchange={(e) => rig.selectDevice(e.currentTarget.value)}
				>
					{#if !rig.settings.deviceId}
						<option value="" disabled>Choose an input</option>
					{/if}
					{#each rig.devices as item (item.id)}
						<option value={item.id}>{item.label || 'Unnamed input'}</option>
					{/each}
				</select>
			</label>
			{#if rig.channelCount > 1}
				<div role="group" aria-label="Input channel">
					<p class="text-sm font-medium" aria-hidden="true">Channel</p>
					<div class="mt-1 grid grid-cols-2 gap-0.5 rounded-lg border border-white/10 p-0.5">
						{#each [0, 1] as channel (channel)}
							<button
								type="button"
								aria-pressed={rig.setup.channel === channel}
								onclick={() => rig.setChannel(channel)}
								class="focus-live min-h-8 rounded-md text-sm font-medium transition-colors duration-150 {rig
									.setup.channel === channel
									? 'bg-fab-yellow text-fab-void'
									: 'text-fab-soft hover:bg-white/8'}"
							>
								Input {channel + 1}
							</button>
						{/each}
					</div>
				</div>
			{/if}
			<label class="block text-sm font-medium">
				Buffer size
				<select
					class="{fabSelect} mt-1"
					value={rig.settings.buffer}
					onchange={(e) => rig.setBuffer(e.currentTarget.value as RigBuffer)}
				>
					<option value="smallest">Smallest</option>
					<option value="normal">Normal</option>
				</select>
			</label>
			<p class="text-xs text-fab-soft">
				A smaller buffer means less delay between the string and your ears. Go bigger if you hear
				crackles. Real amp and NAM each remember their own channel.
			</p>
		</div>
	</RigPopover>
</header>
