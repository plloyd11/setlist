<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { MAX_FREE_LABEL, matchLinks, mentionQuery, type FreeLink } from '#lib/utils/freePlay.js';
	import { field, fieldLabel, microLabel } from './practiceStyles.js';

	/**
	 * What free play was spent on: a name typed in, or a song or technique it's linked to,
	 * so the time counts toward it in the log. Two ways to link: the Link button turns the
	 * field into a search, and an @ typed in the name does the same without leaving it.
	 * The list is the musician's own, read by their browser through RLS, and only once
	 * it's asked for. The Log's Edit uses this too, for entries with nothing behind them.
	 */
	let {
		label = $bindable(),
		link = $bindable(),
		name = 'What you worked on',
		compact = false,
		searchFirst = false,
		kinds = ['song', 'skill']
	}: {
		label: string;
		link: FreeLink | null;
		/** What the field is called */
		name?: string;
		/** For a row in a list: the name is for screen readers, and there's no hint under it */
		compact?: boolean;
		/** Open as a search, for when it was reached by asking to link */
		searchFirst?: boolean;
		/** What it can be linked to. None, and it's a name only. */
		kinds?: FreeLink['kind'][];
	} = $props();

	const uid = $props.id();
	const KIND = { song: 'Song', skill: 'Technique' } as const;

	let links = $state<FreeLink[] | null>(null);
	let loading = false;
	let failed = $state(false);
	let active = $state(0);
	/** The field is a search for now, and the name waits behind it untouched */
	let searching = $state(false);
	let search = $state('');
	/** Put away with Escape or by leaving the field, until the text changes */
	let dismissed = $state(false);
	let input = $state<HTMLInputElement | null>(null);

	let linkable = $derived(kinds.length > 0);
	// What can be linked, in the words it's offered in
	let noun = $derived(
		kinds.length > 1 ? 'song or technique' : kinds[0] === 'skill' ? 'technique' : 'song'
	);
	let nouns = $derived(
		kinds.length > 1 ? 'songs and techniques' : kinds[0] === 'skill' ? 'techniques' : 'songs'
	);
	let offered = $derived(links ? links.filter((each) => kinds.includes(each.kind)) : null);
	let query = $derived(
		!linkable ? null : searching ? search.trim().toLowerCase() : mentionQuery(label)
	);
	let open = $derived(query !== null && !dismissed);
	let options = $derived(open && offered ? matchLinks(offered, query ?? '') : []);

	// A link of a kind that's no longer offered (the type changed) comes off
	$effect(() => {
		if (link && !kinds.includes(link.kind)) link = null;
	});

	onMount(() => {
		if (searchFirst && !link) void startSearch();
	});

	async function load() {
		if (links || loading) return;
		loading = true;
		failed = false;
		// No user filter: RLS returns the caller's own songs plus their bands' linked songs
		const supabase = page.data.supabase;
		const [songs, skills] = await Promise.all([
			supabase.from('songs').select('id, title').order('title'),
			supabase.from('skills').select('id, title').order('title')
		]);
		loading = false;
		if (songs.error || skills.error) {
			failed = true;
			return;
		}
		const as = (kind: FreeLink['kind'], rows: { id: string; title: string }[]) =>
			rows.map((row) => ({ kind, id: row.id, title: row.title }));
		links = [...as('song', songs.data ?? []), ...as('skill', skills.data ?? [])];
	}

	function typed(value: string) {
		if (searching) search = value;
		else label = value;
		dismissed = false;
		active = 0;
		if (linkable && (searching || mentionQuery(value) !== null)) void load();
	}

	async function startSearch() {
		searching = true;
		search = '';
		dismissed = false;
		active = 0;
		void load();
		await tick();
		input?.focus();
	}

	function stopSearch() {
		searching = false;
		search = '';
	}

	function pick(option: FreeLink) {
		link = option;
		stopSearch();
		// A name that was only ever a lookup isn't worth keeping for after an unlink
		if (mentionQuery(label) !== null) label = '';
	}

	async function unlink() {
		link = null;
		await tick();
		input?.focus();
	}

	function keys(event: KeyboardEvent) {
		if (event.key === 'Escape' && (searching || open)) {
			// Only the lookup goes: the form and its minutes stay
			event.preventDefault();
			if (searching) stopSearch();
			else dismissed = true;
		} else if (!open || options.length === 0) {
			// Enter in a search with nothing to pick mustn't log the form under the old name
			if (event.key === 'Enter' && searching) event.preventDefault();
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + options.length) % options.length;
		} else if (event.key === 'Enter') {
			// Enter picks from the list. Without one, it logs the form.
			event.preventDefault();
			pick(options[Math.min(active, options.length - 1)]);
		}
	}

	function left() {
		dismissed = true;
		stopSearch();
	}

	const linkIcon =
		'M6.5 9.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-.8.8M9.5 6.5a3 3 0 0 0-4.2 0L3 8.8A3 3 0 0 0 7.2 13l.8-.8';
</script>

{#if link}
	<div>
		<span class={compact ? 'sr-only' : fieldLabel}>{name}</span>
		<div
			data-testid="free-play-link"
			class="flex items-center gap-2 rounded-lg border border-surface-300 bg-surface-50 pr-1 pl-3 dark:border-surface-600 dark:bg-surface-900 {compact
				? 'min-h-9'
				: 'mt-1 min-h-11'}"
		>
			<svg
				viewBox="0 0 16 16"
				class="h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-300"
				fill="none"
				aria-hidden="true"
			>
				<path d={linkIcon} stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
			</svg>
			<span class="{microLabel} shrink-0">{KIND[link.kind]}</span>
			<span
				class="min-w-0 flex-1 truncate text-sm font-medium text-surface-900 dark:text-surface-100"
			>
				{link.title}
			</span>
			<button
				type="button"
				onclick={unlink}
				aria-label="Remove link"
				class="focus-live flex shrink-0 items-center justify-center rounded-md text-surface-500 hover:bg-surface-100 hover:text-surface-800 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100 {compact
					? 'h-7 w-7'
					: 'h-9 w-9'}"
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
		</div>
	</div>
{:else}
	<div class="relative">
		<label class="block" for="{uid}-input">
			<span class={compact ? 'sr-only' : fieldLabel}>{name}</span>
		</label>
		<div class="flex gap-1.5 {compact ? '' : 'mt-1'}">
			<input
				id="{uid}-input"
				bind:this={input}
				type="text"
				role="combobox"
				aria-autocomplete="list"
				aria-expanded={open && options.length > 0}
				aria-controls="{uid}-list"
				aria-activedescendant={options.length > 0 ? `${uid}-option-${active}` : undefined}
				aria-describedby={compact || !linkable ? undefined : `${uid}-hint`}
				placeholder={searching ? `Search ${nouns}` : undefined}
				value={searching ? search : label}
				oninput={(event) => typed(event.currentTarget.value)}
				onkeydown={keys}
				onfocus={() => (dismissed = false)}
				onblur={left}
				maxlength={MAX_FREE_LABEL}
				autocomplete="off"
				class="min-w-0 flex-1 {compact
					? 'focus-live block h-9 rounded-lg border border-surface-300 bg-surface-50 px-2 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-100 dark:placeholder-surface-300'
					: field}"
			/>
			<!-- Holding the focus in the field keeps its blur from ending the search first -->
			{#if linkable}
				<button
					type="button"
					onmousedown={(event) => event.preventDefault()}
					onclick={() => (searching ? stopSearch() : startSearch())}
					aria-label={searching ? 'Back to the name' : `Link to a ${noun}`}
					class="focus-live inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-surface-300 px-2.5 text-sm font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700 {compact
						? 'h-9'
						: 'min-h-11'}"
				>
					{#if searching}
						<!-- Not "Cancel": the form this sits in has one of its own -->
						Back
					{:else}
						<svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" aria-hidden="true">
							<path d={linkIcon} stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
						</svg>
						Link
					{/if}
				</button>
			{/if}
		</div>
		{#if open}
			<div
				class="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-surface-200 bg-surface-50 shadow-lg dark:border-surface-600 dark:bg-surface-800"
			>
				{#if options.length > 0}
					<ul id="{uid}-list" role="listbox" aria-label={nouns[0].toUpperCase() + nouns.slice(1)}>
						{#each options as option, i (option.kind + option.id)}
							<!-- Reached with the arrow keys from the field, which keeps the focus -->
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<li
								id="{uid}-option-{i}"
								role="option"
								aria-selected={i === active}
								onmousedown={(event) => event.preventDefault()}
								onclick={() => pick(option)}
								onpointerenter={() => (active = i)}
								class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 {i === active
									? 'bg-surface-100 dark:bg-surface-700'
									: ''}"
							>
								<span
									class="min-w-0 flex-1 truncate text-sm font-medium text-surface-900 dark:text-surface-100"
								>
									{option.title}
								</span>
								<span class="{microLabel} shrink-0">{KIND[option.kind]}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p role="status" class="px-3 py-2.5 text-sm text-surface-500 dark:text-surface-300">
						{#if failed}
							Could not load your songs. Type a name instead.
						{:else if !offered}
							Loading…
						{:else if offered.length === 0}
							No {nouns} yet.
						{:else}
							No {noun} by that name.
						{/if}
					</p>
				{/if}
			</div>
		{/if}
		{#if !compact && linkable}
			<p id="{uid}-hint" class="mt-1 text-xs text-surface-500 dark:text-surface-300">
				Link it to a {noun} and the time counts there. Typing @ works too.
			</p>
		{/if}
	</div>
{/if}
