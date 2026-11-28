<script lang="ts">
	import {
		MAX_OWN_STEPS,
		MAX_STEP_MINUTES,
		clampMinutes,
		matchCatalog,
		moveStep,
		stepKey,
		type OwnStep
	} from '#lib/utils/ownSession.js';
	import {
		KIND_TONES,
		microLabel,
		panelFooter,
		panelRows,
		secondaryButton
	} from './practiceStyles.js';

	/**
	 * The editor for a session the musician builds themselves: the run sheet with each
	 * step's minutes, order and a way out, and a search in the footer that adds from
	 * their warm-ups, techniques and songs. Every change is kept as it's made.
	 */
	let {
		steps,
		catalog,
		canCopy,
		onchange,
		oncopy,
		ondone
	}: {
		steps: OwnStep[];
		/** Null until it's loaded */
		catalog: OwnStep[] | null;
		/** Whether Today has a suggestion worth starting from */
		canCopy: boolean;
		onchange: (steps: OwnStep[]) => void;
		oncopy: () => void;
		ondone: () => void;
	} = $props();

	const uid = $props.id();
	const KIND = { 'warm-up': 'Warm-up', technique: 'Technique', song: 'Song' } as const;

	let query = $state('');
	let open = $state(false);
	let active = $state(0);
	let options = $derived(open && catalog ? matchCatalog(catalog, steps, query) : []);
	let full = $derived(steps.length >= MAX_OWN_STEPS);

	function add(item: OwnStep) {
		if (full) return;
		onchange([...steps, { ...item }]);
		query = '';
		active = 0;
	}

	function setMinutes(index: number, value: string) {
		if (value.trim() === '') return;
		onchange(
			steps.map((step, i) => (i === index ? { ...step, minutes: clampMinutes(value) } : step))
		);
	}

	function keys(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) {
			event.preventDefault();
			open = false;
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			open = true;
			if (options.length === 0) return;
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + options.length) % options.length;
		} else if (event.key === 'Enter') {
			// Enter adds the one that's lit, and never anything else
			event.preventDefault();
			if (options.length > 0) add(options[Math.min(active, options.length - 1)]);
		}
	}

	const iconButton =
		'focus-live flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-surface-600 transition-colors duration-150 hover:bg-surface-100 disabled:opacity-30 disabled:hover:bg-transparent dark:text-surface-300 dark:hover:bg-surface-700';
</script>

{#if steps.length > 0}
	<ol class="{panelRows} border-t border-surface-200 dark:border-surface-700">
		{#each steps as step, i (stepKey(step))}
			<li class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 md:px-5">
				<span
					class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold {KIND_TONES[
						step.kind
					]}"
					aria-hidden="true"
				>
					{i + 1}
				</span>
				<span class="min-w-0 flex-1 basis-40">
					<span class="{microLabel} block">{KIND[step.kind]}</span>
					<span class="block truncate text-sm font-medium text-surface-900 dark:text-surface-100">
						{step.label}
					</span>
				</span>
				<span class="ml-auto flex shrink-0 items-center gap-1">
					<label class="mr-1 flex items-center gap-1.5">
						<span class="sr-only">Minutes on {step.label}</span>
						<input
							type="number"
							inputmode="numeric"
							min="1"
							max={MAX_STEP_MINUTES}
							step="1"
							value={step.minutes}
							onchange={(event) => setMinutes(i, event.currentTarget.value)}
							class="focus-live h-9 w-16 rounded-lg border border-surface-300 bg-surface-50 px-2 text-right text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-100"
						/>
						<span aria-hidden="true" class="text-xs text-surface-500 dark:text-surface-300"
							>min</span
						>
					</label>
					<button
						type="button"
						disabled={i === 0}
						onclick={() => onchange(moveStep(steps, i, -1))}
						aria-label="Move {step.label} up"
						class={iconButton}
					>
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
							<path
								d="M4 9.5 8 5.5l4 4"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</button>
					<button
						type="button"
						disabled={i === steps.length - 1}
						onclick={() => onchange(moveStep(steps, i, 1))}
						aria-label="Move {step.label} down"
						class={iconButton}
					>
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
							<path
								d="M4 6.5 8 10.5l4-4"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</button>
					<button
						type="button"
						onclick={() => onchange(steps.filter((_, at) => at !== i))}
						aria-label="Remove {step.label}"
						class="{iconButton} hover:text-danger-600 dark:hover:text-danger-300"
					>
						<svg viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
							<path
								d="M4 4l8 8M12 4l-8 8"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
							/>
						</svg>
					</button>
				</span>
			</li>
		{/each}
	</ol>
{:else}
	<div class="border-t border-surface-200 px-4 py-4 md:px-5 dark:border-surface-700">
		<p class="text-sm font-medium text-surface-900 dark:text-surface-100">Nothing in it yet</p>
		<p class="mt-1 max-w-prose text-sm text-surface-500 dark:text-surface-300">
			Add warm-ups, techniques and songs below, in the order you want to work through them.
		</p>
		{#if canCopy}
			<button type="button" onclick={oncopy} class="{secondaryButton} mt-3">
				Start from the suggestion
			</button>
		{/if}
	</div>
{/if}

<!-- Adding to a list happens at the end of the list -->
<div class="{panelFooter} flex flex-wrap items-start gap-2 rounded-b-xl px-4 py-3 md:px-5">
	<div class="relative min-w-0 flex-1 basis-56">
		<label class="sr-only" for="{uid}-add">Add a warm-up, technique or song</label>
		<input
			id="{uid}-add"
			type="text"
			role="combobox"
			aria-autocomplete="list"
			aria-expanded={options.length > 0}
			aria-controls="{uid}-list"
			aria-activedescendant={options.length > 0 ? `${uid}-option-${active}` : undefined}
			placeholder={full ? `That's the most a session holds` : 'Add a warm-up, technique or song'}
			disabled={full}
			bind:value={query}
			oninput={() => {
				open = true;
				active = 0;
			}}
			onfocus={() => (open = true)}
			onblur={() => (open = false)}
			onkeydown={keys}
			autocomplete="off"
			class="focus-live block min-h-11 w-full rounded-lg border border-surface-300 bg-surface-50 px-3 text-sm text-surface-900 placeholder-surface-500 disabled:opacity-60 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-100 dark:placeholder-surface-300"
		/>
		{#if open && !full}
			<div
				class="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-surface-200 bg-surface-50 shadow-lg dark:border-surface-600 dark:bg-surface-800"
			>
				{#if options.length > 0}
					<ul id="{uid}-list" role="listbox" aria-label="Warm-ups, techniques and songs">
						{#each options as option, i (stepKey(option))}
							<!-- Reached with the arrow keys from the field, which keeps the focus -->
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<li
								id="{uid}-option-{i}"
								role="option"
								aria-selected={i === active}
								onmousedown={(event) => event.preventDefault()}
								onclick={() => add(option)}
								onpointerenter={() => (active = i)}
								class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 {i === active
									? 'bg-surface-100 dark:bg-surface-700'
									: ''}"
							>
								<span
									class="h-2.5 w-2.5 shrink-0 rounded-[3px] {KIND_TONES[option.kind]}"
									aria-hidden="true"
								></span>
								<span
									class="min-w-0 flex-1 truncate text-sm font-medium text-surface-900 dark:text-surface-100"
								>
									{option.label}
								</span>
								<span class="{microLabel} shrink-0">{KIND[option.kind]}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p role="status" class="px-3 py-2.5 text-sm text-surface-500 dark:text-surface-300">
						{#if !catalog}
							Loading…
						{:else if catalog.length === 0}
							No warm-ups, techniques or songs yet.
						{:else if query.trim()}
							Nothing by that name.
						{:else}
							Everything you have is already in.
						{/if}
					</p>
				{/if}
			</div>
		{/if}
	</div>
	<button type="button" onclick={ondone} class={secondaryButton}>Done</button>
</div>
