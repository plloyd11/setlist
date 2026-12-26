<script lang="ts">
	import {
		DRIVE_DB,
		GATE_DB,
		INPUT_DB,
		MASTER_DB,
		PEDAL_DB,
		rig,
		TONE
	} from '#lib/utils/rig.svelte.js';
	import { formatDb, formatLevel } from '#lib/utils/rigFormat.js';
	import { TONE_BANDS } from '#lib/utils/rigResponse.js';
	import { licenseLabel, tone3000Enabled } from '#lib/utils/tone3000.js';
	import { fabLabel } from './fab.js';
	import RigCutKnob from './RigCutKnob.svelte';
	import RigFileMenu from './RigFileMenu.svelte';
	import RigKnob from './RigKnob.svelte';
	import RigLamp from './RigLamp.svelte';
	import RigLevelBar from './RigLevelBar.svelte';
	import RigToggle from './RigToggle.svelte';
	import { BANDS } from './scopeBands.js';

	/**
	 * The row of knobs under the display, in the order the sound goes through them: input
	 * and gate, pedal and amp (a real amp needs neither), the two
	 * filters, then the way out. Side by side,
	 * the row is as tall in either mode, so the display doesn't move on a swap.
	 */
	let nam = $derived(rig.settings.mode === 'nam');
	let model = $derived(rig.models.find((file) => file.id === rig.settings.modelId));
	let pedal = $derived(rig.models.find((file) => file.id === rig.settings.pedalId));
	let pedalLit = $derived(!!pedal && rig.settings.pedalOn);

	const module = 'flex min-w-0 flex-col justify-between gap-2.5 px-3 pt-2.5 pb-2.5';
	const head = 'flex min-h-4 items-center gap-2';
	const WIRING = ['Amp head', 'Load box', 'Interface', 'Cab IR'];
</script>

<div
	class="grid divide-y divide-black/55 rounded-lg bg-fab-chrome ring-1 ring-black/70 @lg:grid-cols-[auto_minmax(0,1fr)] @5xl:flex @5xl:min-h-41 @5xl:divide-x @5xl:divide-y-0"
>
	<div role="group" aria-label="Input" class="{module} @5xl:w-40 @5xl:shrink-0">
		<div class={head}>
			<span class="{fabLabel} text-fab-muted" aria-hidden="true">Input</span>
			<RigLamp
				label="Clip"
				on={rig.monitoring && rig.peakDb > -1}
				title="Lights when the input is too hot. Turn Gain down."
			/>
			<span class="ml-auto">
				<RigToggle
					label="Gate"
					on={rig.setup.gateOn}
					tint="var(--color-fab-green)"
					title="Shuts the sound off between notes. It listens to the guitar and acts after the amp, so it kills the amp's hiss too."
					ontoggle={() => rig.setGateOn(!rig.setup.gateOn)}
				/>
			</span>
		</div>
		<div class="flex items-end gap-1.5">
			<div class="mr-1 h-18 w-2 shrink-0" data-testid="rig-input-meter">
				<RigLevelBar db={rig.peakDb} live={rig.monitoring} />
			</div>
			<RigKnob
				value={rig.setup.inputDb}
				min={INPUT_DB.min}
				max={INPUT_DB.max}
				step={0.5}
				reset={0}
				label="Gain"
				name="Input gain"
				tint="var(--color-fab-green)"
				fill="middle"
				format={formatDb}
				title="Set Gain so your hardest playing stays out of the red. Peaks around -12 dB are plenty."
				onchange={(v) => rig.setInputDb(v)}
			/>
			<RigKnob
				value={rig.setup.gateDb}
				min={GATE_DB.min}
				max={GATE_DB.max}
				step={1}
				reset={-60}
				label="Thresh"
				name="Gate threshold"
				tint="var(--color-fab-green)"
				dimmed={!rig.setup.gateOn}
				format={(v) => (rig.setup.gateOn ? `${v} dB` : 'Off')}
				title="How loud the guitar has to be to open the gate"
				onchange={(v) => rig.setGateDb(v)}
			/>
		</div>
	</div>

	{#if nam}
		<div
			role="group"
			aria-label="Pedal"
			class="{module} @5xl:w-44 @5xl:shrink-0"
			title="A NAM capture of a drive or boost, in front of the amp. It plays at the level it was captured at. Use Boost to hit the amp harder or back it off."
		>
			<div class={head}>
				<span class="{fabLabel} text-fab-muted" aria-hidden="true">Pedal</span>
			</div>
			<div class="w-full max-w-75">
				<RigFileMenu
					label="Pedal"
					noneLabel="No pedal"
					kind="pedal"
					files={rig.modelsFor('pedal')}
					selected={pedal?.id ?? null}
					loading={rig.pedalLoading}
					tint="var(--color-fab-orange)"
					onselect={(id) => rig.selectPedal(id)}
					onadd={(file) => rig.addModel(file, 'pedal')}
				/>
			</div>
			<div class="flex items-start gap-4 px-2 @5xl:justify-center">
				<div class="flex flex-col items-center gap-1.5 pt-0.5">
					<button
						type="button"
						aria-label="Pedal on"
						aria-pressed={rig.settings.pedalOn}
						disabled={!pedal}
						onclick={() => rig.setPedalOn(!rig.settings.pedalOn)}
						class="focus-live flex h-9.5 w-9.5 items-center justify-center rounded-full border transition-colors duration-150 disabled:opacity-40 {pedalLit
							? 'border-fab-orange/70 bg-fab-orange/15 text-fab-orange shadow-[0_0_12px_rgba(245,154,60,0.35)]'
							: 'border-white/10 bg-white/5 text-fab-soft hover:bg-white/10'}"
					>
						<svg
							class="h-4.5 w-4.5"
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
					<span
						class="{fabLabel} {pedalLit ? 'text-fab-orange' : 'text-fab-muted'}"
						aria-hidden="true">{pedalLit ? 'On' : 'Off'}</span
					>
				</div>
				<RigKnob
					value={rig.settings.pedalDb}
					min={PEDAL_DB.min}
					max={PEDAL_DB.max}
					step={0.5}
					reset={0}
					label="Boost"
					tint="var(--color-fab-orange)"
					fill="middle"
					disabled={!pedalLit}
					format={formatDb}
					onchange={(v) => rig.setPedalDb(v)}
				/>
			</div>
		</div>

		<div role="group" aria-label="Amp" class="{module} @lg:col-span-2 @5xl:flex-1">
			<div class={head}>
				<span class="{fabLabel} text-fab-muted" aria-hidden="true">Amp</span>
				<span class="ml-auto">
					<RigToggle
						label="EQ"
						name="Amp EQ"
						on={rig.setup.toneOn}
						tint="var(--color-fab-yellow)"
						title="The amp's tone stack: the five coloured knobs, and their dots on the display."
						ontoggle={() => rig.setToneOn(!rig.setup.toneOn)}
					/>
				</span>
			</div>
			<div class="flex min-w-0 items-center gap-3">
				<div class="w-75 max-w-full min-w-0 shrink">
					<RigFileMenu
						label="Amp model"
						noneLabel="No amp model"
						kind="nam"
						files={rig.modelsFor('amp')}
						selected={model?.id ?? null}
						loading={rig.modelLoading}
						tint="var(--color-fab-yellow)"
						onselect={(id) => rig.selectModel(id)}
						onadd={(file) => rig.addModel(file)}
					/>
				</div>
				<p class="hidden min-w-0 flex-1 truncate text-xs text-fab-muted @sm:block">
					{#if model?.source}
						By {model.source.creator} · {licenseLabel(model.source.license)} · TONE3000
					{:else if rig.modelsFor('amp').length === 0}
						{tone3000Enabled ? 'Add a .nam model, or browse TONE3000' : 'Add a .nam model'}
					{/if}
				</p>
			</div>
			<div class="grid grid-cols-4 justify-items-center gap-y-3 @lg:grid-cols-7">
				<RigKnob
					value={rig.setup.driveDb}
					min={DRIVE_DB.min}
					max={DRIVE_DB.max}
					step={0.5}
					reset={0}
					label="Gain"
					name="Amp gain"
					fill="middle"
					format={formatDb}
					title="How hard the guitar hits the amp model"
					onchange={(v) => rig.setDriveDb(v)}
				/>
				<!-- The tone stack, each knob in the colour of its dot on the display -->
				{#each TONE_BANDS as band, i (band)}
					<RigKnob
						value={rig.setup.tone[i]}
						min={TONE.min}
						max={TONE.max}
						step={0.1}
						reset={TONE.flat}
						label={BANDS[band].title}
						tint={BANDS[band].color}
						fill="middle"
						dimmed={!rig.setup.toneOn}
						format={(v) => v.toFixed(1)}
						onchange={(v) => rig.setTone(band, v)}
					/>
				{/each}
				<RigKnob
					value={rig.setup.masterDb}
					min={MASTER_DB.min}
					max={MASTER_DB.max}
					step={0.5}
					reset={0}
					label="Master"
					format={formatDb}
					title="Every model is evened out to the same level, as the NAM plugin does. If it's quiet, turn Master up."
					onchange={(v) => rig.setMasterDb(v)}
				/>
			</div>
		</div>
	{:else}
		<!-- With a real amp there's nothing to model: this says how it's wired instead -->
		<div role="group" aria-label="Real amp" class="{module} @5xl:flex-1">
			<div class={head}>
				<span class="{fabLabel} text-fab-muted" aria-hidden="true">Real amp</span>
			</div>
			<div class="flex flex-1 flex-col justify-center gap-3">
				<ol class="flex flex-wrap items-center gap-2 text-xs font-medium">
					{#each WIRING as step, i (step)}
						<li class="flex items-center gap-2">
							{#if i > 0}<span class="text-fab-muted" aria-hidden="true">→</span>{/if}
							<span
								class="rounded-full border bg-white/6 px-2.5 py-1 {i === WIRING.length - 1
									? 'border-fab-teal/50 text-fab-teal'
									: 'border-white/10'}">{step}</span
							>
						</li>
					{/each}
				</ol>
				<p class="max-w-[38rem] text-xs text-fab-soft">
					Run your head into its load box, and the load box's line out into the interface. The amp
					handles gain and tone, so there's no tone stack here. The cab IR stands in for the
					speaker.
				</p>
			</div>
		</div>
	{/if}

	<!-- Either kind of rig gets these: they tidy the ends of the sound before the cab -->
	<div role="group" aria-label="Filters" class="{module} @5xl:w-34 @5xl:shrink-0">
		<div class={head}>
			<span class="{fabLabel} text-fab-muted" aria-hidden="true">Filters</span>
		</div>
		<div class="flex gap-1 @5xl:justify-center">
			<RigCutKnob
				band="lowCut"
				label="Hi pass"
				name="High pass"
				title="High pass: cuts everything below this. Turn it up to clear out rumble and boom. Double-click to turn it off."
			/>
			<RigCutKnob
				band="highCut"
				label="Lo pass"
				name="Low pass"
				title="Low pass: cuts everything above this. Turn it down to tame fizz. Double-click to turn it off."
			/>
		</div>
	</div>

	<div
		role="group"
		aria-label="Output"
		class="{module} @5xl:w-26 @5xl:shrink-0"
		title="How loud it is in your headphones. Takes are recorded before this knob, so turning it down doesn't make them quieter."
	>
		<div class="{head} justify-between">
			<span class="{fabLabel} text-fab-muted" aria-hidden="true">Output</span>
			<RigLamp
				label="Limit"
				on={rig.monitoring && rig.limiting}
				title="Lights when the safety limiter turns the sound down. It's there to protect your ears."
			/>
		</div>
		<div class="flex px-2 @5xl:justify-center">
			<RigKnob
				value={rig.setup.level}
				step={0.01}
				reset={0.3}
				label="Level"
				tint="var(--color-fab-teal)"
				format={formatLevel}
				onchange={(v) => rig.setLevel(v)}
			/>
		</div>
	</div>
</div>
