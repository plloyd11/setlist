<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Digits from '#lib/components/ui/Digits.svelte';
	import {
		DEFAULT_FREE_LABEL,
		MAX_FREE_MINUTES,
		dayKey,
		freeSeconds,
		loadFreeTimer,
		logFreePlay,
		minutesToOffer,
		newFreeTimer,
		saveFreeTimer,
		startOfAddedTime,
		type FreeLink,
		type FreeTimer
	} from '#lib/utils/freePlay.js';
	import { formatPracticeTime } from '#lib/utils/practiceTime.js';
	import FreePlayName from './FreePlayName.svelte';
	import {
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
	 * technique picked with an @. After that it's a session like any other, and the Log's
	 * Edit corrects it.
	 */
	let { userId }: { userId: string } = $props();

	let timer = $state<FreeTimer | null>(null);
	/** Adding time by hand, with no timer behind it */
	let adding = $state<{ sessionId: string; itemId: string } | null>(null);
	let now = $state(Date.now());

	let label = $state(DEFAULT_FREE_LABEL);
	/** The song or technique this counts toward, in place of a name */
	let link = $state<FreeLink | null>(null);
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
		timer = loadFreeTimer(userId);
		now = Date.now();
		if (timer && timer.stoppedAt !== null) minutes = minutesToOffer(freeSeconds(timer, now));
	});

	$effect(() => {
		if (!running) return;
		const interval = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(interval);
	});

	function keep(next: FreeTimer | null) {
		timer = next;
		saveFreeTimer(userId, next);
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
		if (timer) keep(null);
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
			startedAt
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
		if (!label.trim()) label = DEFAULT_FREE_LABEL;
		// The week beside this, and the day's total on the next practice screen
		void invalidateAll();
	}

	/** Free play runs long: past an hour the reading turns to h:mm:ss */
	function reading(total: number): string {
		const pad = (n: number) => String(n).padStart(2, '0');
		const h = Math.floor(total / 3600);
		const m = Math.floor((total % 3600) / 60);
		const s = total % 60;
		return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
	}

	const clockTime = (ms: number) =>
		new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
</script>

<section aria-label="Free play" class="{panel} px-4 py-3.5">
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
					<span class="sr-only">Timed </span><Digits value={reading(seconds)} />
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
			<FreePlayName bind:label bind:link />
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
