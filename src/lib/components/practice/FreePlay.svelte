<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Digits from '#lib/components/ui/Digits.svelte';
	import { freePlay } from '#lib/stores/freePlay.svelte.js';
	import {
		DEFAULT_FREE_LABEL,
		MAX_FREE_MINUTES,
		dayKey,
		freeReading,
		freeSeconds,
		logFreePlay,
		minutesToOffer,
		newFreeTimer,
		startOfAddedTime,
		WRITING_LABEL,
		type FreeLink,
		type FreeTimer
	} from '#lib/utils/freePlay.js';
	import { formatPracticeTime } from '#lib/utils/practiceTime.js';
	import FreePlayName from './FreePlayName.svelte';
	import {
		KIND_TONES,
		field,
		fieldLabel,
		microLabel,
		panel,
		primaryButton,
		secondaryButton
	} from './practiceStyles.js';

	/**
	 * Practice the app can't see: an amp in the room, an acoustic on the sofa. A timer
	 * started and stopped by hand, or time added afterwards, and either way the minutes
	 * can be put right before they're logged. It goes under a name, or against a song or
	 * technique picked with an @. Marked as songwriting, it counts as writing, and can name
	 * the song being written. After that it's a session like any other, and the Log's
	 * Edit corrects it.
	 *
	 * The timer itself is the app's (stores/freePlay), so a chip can show it on every
	 * other page while it runs.
	 */
	let { userId }: { userId: string } = $props();

	let timer = $derived(freePlay.timer);
	/** Adding time by hand, with no timer behind it */
	let adding = $state<{ sessionId: string; itemId: string } | null>(null);
	let now = $state(Date.now());

	let label = $state(DEFAULT_FREE_LABEL);
	/** The song or technique this counts toward, in place of a name */
	let link = $state<FreeLink | null>(null);
	/** It was writing, not playing: it logs as songwriting */
	let writing = $state(false);
	let minutes = $state<number | null>(null);
	let day = $state('');
	let saving = $state(false);
	let problem = $state<string | null>(null);
	/** What was just logged, for the line that says so */
	let logged = $state<{ seconds: number; on: string | null } | null>(null);

	let running = $derived(!!timer && timer.stoppedAt === null);
	let reviewing = $derived(!!adding || (!!timer && timer.stoppedAt !== null));
	let seconds = $derived(timer ? freeSeconds(timer, now) : 0);
	let today = $derived(dayKey(new Date(now)));

	// The timer lives in this browser, so it can only be picked up after hydration
	onMount(() => {
		freePlay.connect(userId);
		freePlay.panels++;
		now = Date.now();
		if (timer && timer.stoppedAt !== null) minutes = minutesToOffer(freeSeconds(timer, now));
		return () => freePlay.panels--;
	});

	$effect(() => {
		if (!running) return;
		const interval = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(interval);
	});

	function keep(next: FreeTimer | null) {
		freePlay.set(next);
	}

	function start() {
		now = Date.now();
		logged = null;
		problem = null;
		keep(newFreeTimer(now));
	}

	function stop() {
		if (!timer) return;
		now = Date.now();
		keep({ ...timer, stoppedAt: now });
		minutes = minutesToOffer(freeSeconds(timer, now));
	}

	/** Stopped by mistake: carry on from the same start, as if it never stopped */
	function carryOn() {
		if (!timer) return;
		now = Date.now();
		problem = null;
		keep({ ...timer, stoppedAt: null });
	}

	function add() {
		now = Date.now();
		logged = null;
		problem = null;
		minutes = null;
		day = dayKey(new Date(now));
		adding = { sessionId: crypto.randomUUID(), itemId: crypto.randomUUID() };
	}

	function discard() {
		adding = null;
		problem = null;
		link = null;
		setWriting(false);
		if (timer) keep(null);
	}

	/** The default name follows along, so it doesn't log writing as "Free play" */
	function setWriting(on: boolean) {
		writing = on;
		if (on && label.trim() === DEFAULT_FREE_LABEL) label = WRITING_LABEL;
		if (!on && label.trim() === WRITING_LABEL) label = DEFAULT_FREE_LABEL;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const ids = timer ?? adding;
		if (!ids || saving) return;

		// A linked entry takes the title, so the log files it with the rest of that song's time
		const name = link ? link.title : label.trim();
		if (!name) {
			problem = 'Give it a name, so the log can show what it was.';
			return;
		}
		if (!Number.isInteger(minutes) || minutes === null || minutes < 1) {
			problem = 'Minutes must be a whole number, 1 or more.';
			return;
		}
		if (minutes > MAX_FREE_MINUTES) {
			problem = `Minutes can go up to ${MAX_FREE_MINUTES}, which is a whole day.`;
			return;
		}
		const amount = minutes * 60;
		const startedAt = timer ? timer.startedAt : startOfAddedTime(day, amount, Date.now());
		if (startedAt === null) {
			problem = 'Pick a day up to today.';
			return;
		}

		saving = true;
		problem = null;
		const saved = await logFreePlay({
			sessionId: ids.sessionId,
			itemId: ids.itemId,
			label: name,
			link,
			seconds: amount,
			startedAt,
			...(writing ? { kind: 'songwriting' as const } : {})
		});
		saving = false;
		if (!saved) {
			problem = 'Could not log that. Check your connection and try again.';
			return;
		}
		adding = null;
		keep(null);
		logged = { seconds: amount, on: link?.title ?? null };
		link = null;
		setWriting(false);
		if (!label.trim()) label = DEFAULT_FREE_LABEL;
		// The week beside this, and the day's total on the next practice screen
		void invalidateAll();
	}

	const clockTime = (ms: number) =>
		new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
</script>

<section id="free-play" aria-label="Free play" class="{panel} px-4 py-3.5">
	<div class="flex items-end justify-between gap-3">
		<div>
			<h2 class={microLabel}>Free play</h2>
			<!-- Time added by hand has no timer behind it, so there's nothing to read -->
			{#if !adding}
				<p
					data-testid="free-play-clock"
					aria-live="off"
					class="mt-1 font-display text-3xl leading-none font-bold {running
						? 'text-accent-600 dark:text-accent-hot'
						: 'text-surface-500 dark:text-surface-300'}"
				>
					<span class="sr-only">Timed </span><Digits value={freeReading(seconds)} />
				</p>
			{/if}
		</div>
		{#if running}
			<button type="button" onclick={stop} class={primaryButton}>Stop timer</button>
		{:else if timer}
			<button type="button" onclick={carryOn} class={secondaryButton}>Keep timing</button>
		{:else if !adding}
			<button type="button" onclick={start} class={secondaryButton}>Start timer</button>
		{/if}
	</div>

	{#if reviewing}
		<form onsubmit={save} novalidate class="mt-3 flex flex-col gap-3">
			<FreePlayName bind:label bind:link kinds={writing ? ['song'] : ['song', 'skill']} />
			<button
				type="button"
				aria-pressed={writing}
				onclick={() => setWriting(!writing)}
				class="focus-live inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150 {writing
					? 'border-ink-500 text-surface-900 dark:border-ink-300 dark:text-surface-100'
					: 'border-surface-300 text-surface-600 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-700'}"
			>
				<span
					class="h-2.5 w-2.5 shrink-0 rounded-sm {writing
						? KIND_TONES.songwriting
						: 'border border-surface-400'}"
					aria-hidden="true"
				></span>
				Songwriting
			</button>
			<div class="flex gap-3">
				<label class="block w-24 shrink-0">
					<span class={fieldLabel}>Minutes</span>
					<input
						type="number"
						inputmode="numeric"
						min="1"
						max={MAX_FREE_MINUTES}
						step="1"
						bind:value={minutes}
						class="{field} mt-1"
					/>
				</label>
				{#if adding}
					<label class="block min-w-0 flex-1">
						<span class={fieldLabel}>Day</span>
						<input type="date" max={today} bind:value={day} class="{field} mt-1" />
					</label>
				{/if}
			</div>
			{#if problem}
				<p role="alert" class="text-sm text-danger-600 dark:text-danger-300">{problem}</p>
			{/if}
			<div class="flex justify-end gap-2">
				<button type="button" onclick={discard} class={secondaryButton}>
					{adding ? 'Cancel' : 'Discard'}
				</button>
				<button type="submit" disabled={saving} class="{primaryButton} disabled:opacity-50">
					{saving ? 'Logging…' : 'Log it'}
				</button>
			</div>
		</form>
	{:else if running && timer}
		<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
			Started at {clockTime(timer.startedAt)}. It keeps counting with the screen off or the tab
			closed.
		</p>
	{:else}
		<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
			For time away from the screen, like an amp in the room. Time it as you go, or add it
			afterwards.
		</p>
		<button type="button" onclick={add} class="{secondaryButton} mt-3">Add time</button>
	{/if}

	{#if logged !== null && !reviewing && !running}
		<p role="status" class="mt-2 text-sm text-surface-700 dark:text-surface-200">
			Logged {formatPracticeTime(logged.seconds)}{logged.on ? ` on ${logged.on}` : ''}.
			<a
				href="/practice/log"
				class="focus-live underline hover:text-surface-900 dark:hover:text-surface-100"
			>
				Change it in the Log
			</a>
		</p>
	{/if}
</section>
