<script lang="ts">
	import { onMount } from 'svelte';
	import type { SubmitFunction } from './$types';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import Digits from '#lib/components/ui/Digits.svelte';
	import FreePlayName from '#lib/components/practice/FreePlayName.svelte';
	import { amendJournal } from '#lib/components/practice/practiceTracker.svelte.js';
	import AddTime from '#lib/components/practice/log/AddTime.svelte';
	import LogBoard from '#lib/components/practice/log/LogBoard.svelte';
	import MostPracticed from '#lib/components/practice/log/MostPracticed.svelte';
	import StatusChip from '#lib/components/practice/StatusChip.svelte';
	import {
		KIND_TONES,
		panel,
		panelRows,
		primaryButton,
		rowLink,
		secondaryButton,
		sectionHeading
	} from '#lib/components/practice/practiceStyles.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import type { FreeLink } from '#lib/utils/freePlay.js';
	import { rememberTimeZone } from '#lib/utils/gigDate.js';
	import { KIND_NAMES, type LogKind } from '#lib/utils/practiceLog.js';
	import { formatPracticeTime } from '#lib/utils/practiceTime.js';

	let { data, form } = $props();

	onMount(() => {
		// Tell the server which day it is here, or an evening's practice in the US lands
		// on tomorrow's bar
		if (rememberTimeZone(data.timeZone)) invalidateAll();
	});

	// One type on its own: the board's legend sets it, and the lists below follow
	let kind = $state<LogKind | null>(null);
	// Add time's "Logged …" line, held here so it outlasts the empty state it was sent from
	let logged = $state<string | null>(null);
	let sessions = $derived(
		kind
			? data.sessions
					.map((s) => ({ ...s, items: s.items.filter((item) => item.type === kind) }))
					.filter((s) => s.items.length > 0)
			: data.sessions
	);
	// Paging to another week, month or year keeps this one on screen until it lands
	let loading = $derived(navigating.to?.url.pathname === page.url.pathname);
	let unit = $derived(data.log.period.range);

	// One session is corrected at a time: its rows turn into fields, and nothing is
	// changed or removed until Save
	let editing = $state<string | null>(null);
	let removed = $state<string[]>([]);
	let saving = $state(false);
	/**
	 * Names being put right, by item. Only for items with nothing behind them, such as
	 * free play: the rest carry a copy of a title, which isn't the log's to change.
	 */
	let names = $state<Record<string, { label: string; link: FreeLink | null }>>({});

	const isUnlinked = (item: {
		song_id: string | null;
		exercise_id: string | null;
		skill_id: string | null;
	}) => !item.song_id && !item.exercise_id && !item.skill_id;

	/**
	 * What an item with nothing behind it can be tied to, by its type. Writing names the
	 * song being written and stays writing; a warm-up added by hand has only its name.
	 */
	const LINKS_FOR: Record<LogKind, ('song' | 'skill')[]> = {
		'warm-up': [],
		technique: ['skill'],
		song: ['song', 'skill'],
		songwriting: ['song']
	};

	/** The item whose name field opens as a search, when Edit was reached by its Link */
	let linkFirst = $state<string | null>(null);

	function edit(sessionId: string | null, linkItemId: string | null = null) {
		editing = sessionId;
		linkFirst = linkItemId;
		removed = [];
		const session = data.sessions.find((s) => s.id === sessionId);
		names = Object.fromEntries(
			(session?.items ?? [])
				.filter(isUnlinked)
				.map((item) => [item.id, { label: item.label, link: null }])
		);
	}

	const saveEdit: SubmitFunction = () => {
		saving = true;
		return async ({ result, update }) => {
			const userId = page.data.user?.id;
			if (result.type === 'success' && result.data?.edited && userId) {
				// Or the clock's next save from this browser would put the old time back
				amendJournal(userId, result.data.edited);
			}
			await update({ reset: false });
			saving = false;
			if (result.type === 'success') edit(null);
		};
	};

	/** A row's own action: an edge and an icon, so it reads as a control and not as a caption */
	const rowButton =
		'focus-live inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-surface-300 font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700';
	const linkIcon =
		'M6.5 9.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-.8.8M9.5 6.5a3 3 0 0 0-4.2 0L3 8.8A3 3 0 0 0 7.2 13l.8-.8';

	const total = (items: { practice_seconds: number }[]) =>
		items.reduce((sum, item) => sum + item.practice_seconds, 0);

	function hrefFor(item: {
		song_id: string | null;
		exercise_id: string | null;
		skill_id: string | null;
	}): string | null {
		if (item.song_id) return `/songs/${item.song_id}/practice?from=/practice/log`;
		if (item.exercise_id) return `/exercises/${item.exercise_id}?from=/practice/log`;
		if (item.skill_id) return `/practice/techniques/${item.skill_id}`;
		return null;
	}

	const weekday = (iso: string) =>
		new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
	const monthDay = (iso: string) =>
		new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
</script>

<svelte:head>
	<title>Practice log · Setlist</title>
</svelte:head>

{#if !data.log.earliest && data.todos.length === 0}
	<div class="{panel} p-4 md:p-5">
		<p class="font-display text-xl text-surface-900 dark:text-surface-100">Nothing logged yet</p>
		<p class="mt-1 max-w-prose text-sm text-surface-500 dark:text-surface-300">
			Start the clock on a song, a warm-up or a technique, or record on Ideas, and the time shows up
			here, by week, month and year. Playing or writing away from the app? Add the time by hand.
			Only you can see this.
		</p>
		<div class="mt-4 flex flex-wrap gap-2">
			<a href="/practice/shed" class="{primaryButton} inline-flex items-center">Pick a song</a>
			<a href="/practice/warm-up" class="{secondaryButton} inline-flex items-center">
				Set up a warm-up
			</a>
		</div>
		<div class="mt-4">
			<AddTime bind:done={logged} />
		</div>
	</div>
{:else}
	<!-- On a phone: the board, what got the time, then session by session. Anywhere wider
	     the side lists sit beside both. The second row takes any spare height, so a long
	     rail never opens a gap between the board and the sessions. -->
	<div
		class="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,1fr)_20rem] md:grid-rows-[auto_1fr] md:items-start"
	>
		<div class="min-w-0 md:col-start-1 md:row-start-1">
			<LogBoard log={data.log} bind:kind {loading} />
		</div>

		<div class="flex min-w-0 flex-col gap-6 md:col-start-2 md:row-span-2 md:row-start-1">
			<MostPracticed items={data.log.items} {kind} />

			{#if data.todos.length > 0}
				<section aria-label="To work on">
					<h2 class={sectionHeading}>To work on</h2>
					<ul class="{panel} {panelRows} mt-2 overflow-hidden">
						{#each data.todos as todo (todo.songId)}
							<li>
								<a href="/songs/{todo.songId}/practice?from=/practice/log" class={rowLink}>
									<span class="min-w-0 flex-1">
										<span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
											<span
												class="max-w-full truncate text-sm font-medium text-surface-900 dark:text-surface-100"
											>
												{todo.title}
											</span>
											<StatusChip status={todo.status} />
										</span>
										{#if todo.note}
											<span
												class="mt-0.5 block truncate text-xs text-surface-500 dark:text-surface-300"
											>
												{todo.note}
											</span>
										{/if}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>

		<section class="min-w-0 md:col-start-1 md:row-start-2" aria-label="Sessions">
			<!-- Time the app didn't see goes in here: a type showing on its own makes way for it -->
			<AddTime
				bind:done={logged}
				onlogged={(type) => (kind && kind !== type ? (kind = null) : null)}
			>
				{#snippet heading()}
					<h2 class={sectionHeading}>
						Sessions{#if kind}
							<span class="text-sm font-normal text-surface-500 dark:text-surface-300">
								· {KIND_NAMES[kind].toLowerCase()} only
							</span>
						{/if}
					</h2>
				{/snippet}
			</AddTime>
			{#if sessions.length === 0}
				<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
					Nothing logged this {unit}{kind ? ` as ${KIND_NAMES[kind].toLowerCase()}` : ''}.
				</p>
			{:else}
				<ol
					class="{panel} {panelRows} mt-2 transition-opacity duration-150 {loading
						? 'opacity-50'
						: ''}"
				>
					{#each sessions as session (session.id)}
						{@const isEditing = editing === session.id}
						{@const on = `${weekday(session.startedAt)}, ${monthDay(session.startedAt)}`}
						<!-- On a phone the day and the total share a line and the items run under
						     them. Wider, it's three columns: day, items, total and Edit. -->
						<li
							class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2.5 px-4 py-3.5 first:rounded-t-xl last:rounded-b-xl md:grid-cols-[4.5rem_minmax(0,1fr)_auto] md:gap-x-6 {isEditing
								? 'bg-surface-100/60 dark:bg-surface-900/40'
								: ''}"
						>
							<div class="col-start-1 row-start-1 flex items-baseline gap-2 md:block md:pt-1.5">
								<p
									class="font-display text-base leading-tight font-semibold text-surface-900 dark:text-surface-100"
								>
									{weekday(session.startedAt)}
								</p>
								<p class="text-xs text-surface-500 dark:text-surface-300">
									{monthDay(session.startedAt)}
								</p>
							</div>

							{#if isEditing}
								<form
									method="POST"
									action="?/edit"
									use:enhance={saveEdit}
									aria-label="Edit session on {on}"
									class="col-span-2 row-start-2 min-w-0 md:col-start-2 md:row-start-1"
								>
									<input type="hidden" name="session" value={session.id} />
									<ul class="flex flex-col gap-2">
										{#each session.items as item (item.id)}
											{@const gone = removed.includes(item.id)}
											{@const naming = gone ? undefined : names[item.id]}
											<li
												class="flex min-h-9 flex-wrap items-center justify-end gap-x-2.5 gap-y-2 text-sm"
											>
												{#if naming}
													<!-- Wide enough to type in: on a phone the minutes drop to a line below -->
													<div class="min-w-0 flex-1 basis-56">
														<FreePlayName
															bind:label={naming.label}
															bind:link={naming.link}
															name="Name of {item.label}"
															compact
															searchFirst={linkFirst === item.id}
															kinds={LINKS_FOR[item.type]}
														/>
														{#if naming.link}
															<input
																type="hidden"
																name="link-{item.id}"
																value="{naming.link.kind}:{naming.link.id}"
															/>
														{:else}
															<input type="hidden" name="label-{item.id}" value={naming.label} />
														{/if}
													</div>
												{:else}
													<span class="flex min-w-0 flex-1 items-center gap-2.5">
														<span
															class="h-2.5 w-2.5 shrink-0 rounded-[3px] {gone
																? 'bg-surface-300 dark:bg-surface-600'
																: KIND_TONES[item.type]}"
															aria-hidden="true"
														></span>
														<span
															class="min-w-0 truncate {gone
																? 'text-surface-500 line-through dark:text-surface-300'
																: 'font-medium text-surface-900 dark:text-surface-100'}"
														>
															{item.label}
														</span>
													</span>
												{/if}
												{#if gone}
													<!-- Not "remove": a field's name shadows the form's own method of that
														     name, which is how Svelte takes the form off the page -->
													<input type="hidden" name="removed" value={item.id} />
													<span class="text-xs text-surface-500 dark:text-surface-300">
														Goes when you save
													</span>
													<button
														type="button"
														onclick={() => (removed = removed.filter((id) => id !== item.id))}
														aria-label="Keep {item.label}"
														class="{rowButton} h-9 px-2.5 text-sm"
													>
														Undo
													</button>
												{:else}
													<label class="flex shrink-0 items-center gap-1.5">
														<span class="sr-only">Minutes on {item.label}</span>
														<input
															name="minutes-{item.id}"
															type="number"
															inputmode="numeric"
															min="0"
															max="1440"
															step="1"
															required
															value={Math.round(item.practice_seconds / 60)}
															class="focus-live h-9 w-16 rounded-lg border border-surface-300 bg-surface-50 px-2 text-right text-sm text-surface-900 dark:border-surface-600 dark:bg-surface-900 dark:text-surface-100"
														/>
														<span
															aria-hidden="true"
															class="text-xs text-surface-500 dark:text-surface-300"
														>
															min
														</span>
													</label>
													<button
														type="button"
														onclick={() => (removed = [...removed, item.id])}
														aria-label="Remove {item.label}"
														class="focus-live inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-danger-600 hover:bg-danger-50 dark:text-danger-300 dark:hover:bg-danger-300/10"
													>
														<svg
															viewBox="0 0 16 16"
															class="h-3.5 w-3.5"
															fill="none"
															aria-hidden="true"
														>
															<path
																d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M6.75 7v3.5M9.25 7v3.5"
																stroke="currentColor"
																stroke-width="1.3"
																stroke-linecap="round"
																stroke-linejoin="round"
															/>
														</svg>
														Remove
													</button>
												{/if}
											</li>
										{/each}
									</ul>
									{#if form?.error}
										<p role="alert" class="mt-2 text-sm text-danger-600 dark:text-danger-300">
											{form.error}
										</p>
									{/if}
									<div class="mt-3 flex justify-end gap-2">
										<button type="button" onclick={() => edit(null)} class={secondaryButton}>
											Cancel
										</button>
										<button
											type="submit"
											disabled={saving}
											class="{primaryButton} disabled:opacity-50"
										>
											{saving ? 'Saving…' : 'Save'}
										</button>
									</div>
								</form>
							{:else}
								<ul
									class="col-span-2 row-start-2 flex min-w-0 flex-col gap-1 md:col-span-1 md:col-start-2 md:row-start-1"
								>
									{#each session.items as item (item.id)}
										{@const href = hrefFor(item)}
										<li class="flex min-h-9 items-center gap-2.5 text-sm">
											<span
												class="h-2.5 w-2.5 shrink-0 rounded-[3px] {KIND_TONES[item.type]}"
												aria-hidden="true"
											></span>
											<span class="sr-only">{KIND_NAMES[item.type]}:</span>
											{#if href}
												<!-- The arrow is what says this one goes somewhere -->
												<a
													{href}
													class="group focus-live -my-1.5 inline-flex min-w-0 items-center gap-1 py-1.5 font-medium text-surface-900 hover:text-accent-700 dark:text-surface-100 dark:hover:text-accent-300"
												>
													<span class="truncate">{item.label}</span>
													<svg
														viewBox="0 0 16 16"
														class="h-3.5 w-3.5 shrink-0 text-surface-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-current motion-reduce:transition-none dark:text-surface-300"
														fill="none"
														aria-hidden="true"
													>
														<path
															d="M6 3.5 10.5 8 6 12.5"
															stroke="currentColor"
															stroke-width="1.5"
															stroke-linecap="round"
															stroke-linejoin="round"
														/>
													</svg>
												</a>
											{:else}
												<span
													class="min-w-0 truncate font-medium text-surface-900 dark:text-surface-100"
												>
													{item.label}
												</span>
												<!-- Nothing behind it yet: its time counts toward no song until it's linked -->
												{#if LINKS_FOR[item.type].length > 0}
													<button
														type="button"
														onclick={() => edit(session.id, item.id)}
														aria-label="Link {item.label} to a {item.type === 'technique'
															? 'technique'
															: item.type === 'song'
																? 'song or technique'
																: 'song'}"
														class="{rowButton} h-7 px-2 text-xs"
													>
														<svg viewBox="0 0 16 16" class="h-3 w-3" fill="none" aria-hidden="true">
															<path
																d={linkIcon}
																stroke="currentColor"
																stroke-width="1.5"
																stroke-linecap="round"
															/>
														</svg>
														Link
													</button>
												{/if}
											{/if}
											{#if session.items.length > 1 || item.run_seconds}
												<span class="ml-auto shrink-0 pl-2 text-surface-500 dark:text-surface-300">
													{#if item.run_seconds}
														<span class="text-xs">
															timed {formatDuration(item.run_seconds)}{session.items.length > 1
																? ' ·'
																: ''}
														</span>
													{/if}
													{#if session.items.length > 1}
														<Digits value={formatPracticeTime(item.practice_seconds)} />
													{/if}
												</span>
											{/if}
										</li>
									{/each}
								</ul>

								<div class="col-start-2 row-start-1 flex items-center gap-3 md:col-start-3">
									<p
										class="font-display text-base leading-none font-bold text-surface-900 dark:text-surface-100"
									>
										<span class="sr-only">Total </span><span
											>{formatPracticeTime(total(session.items))}</span
										>
									</p>
									<button
										type="button"
										onclick={() => edit(session.id)}
										aria-label="Edit session on {on}"
										class="{rowButton} h-9 px-3 text-sm"
									>
										<svg viewBox="0 0 16 16" class="h-3.5 w-3.5" fill="none" aria-hidden="true">
											<path
												d="M10.5 3 13 5.5 5.75 12.75 3 13l.25-2.75L10.5 3Z"
												stroke="currentColor"
												stroke-width="1.3"
												stroke-linejoin="round"
											/>
										</svg>
										Edit
									</button>
								</div>
							{/if}
						</li>
					{/each}
				</ol>
				{#if data.log.sessionCount > data.sessions.length}
					<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
						The latest {data.sessions.length} of {data.log.sessionCount} sessions this {unit}. Open
						a month for the rest.
					</p>
				{/if}
			{/if}
		</section>
	</div>
{/if}
