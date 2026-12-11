<script lang="ts">
	import type { Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import FreePlayName from '#lib/components/practice/FreePlayName.svelte';
	import {
		KIND_TONES,
		field,
		fieldLabel,
		primaryButton,
		secondaryButton
	} from '#lib/components/practice/practiceStyles.js';
	import {
		MAX_FREE_MINUTES,
		dayKey,
		logFreePlay,
		startOfAddedTime,
		type FreeKind,
		type FreeLink
	} from '#lib/utils/freePlay.js';
	import { LOG_KINDS, type LogKind } from '#lib/utils/practiceLog.js';
	import { formatPracticeTime } from '#lib/utils/practiceTime.js';

	/**
	 * Time the app didn't see, put on the log by hand: an hour on the amp in the room,
	 * an evening writing on the sofa. It goes in as free play does (logFreePlay), as its
	 * own session on the day chosen, so it counts in every total like the rest. The type
	 * says how it's counted; a link puts it against one of the musician's songs or
	 * techniques, as the type allows. Writing can name the song being written.
	 */
	let {
		heading,
		onlogged,
		done = $bindable(null)
	}: {
		/** What sits at the left of the button's row: the section's heading */
		heading?: Snippet;
		onlogged?: (kind: LogKind) => void;
		/**
		 * The "Logged …" line. Bound by the page, because the first entry from the empty
		 * state swaps that copy of the form for the one over the sessions.
		 */
		done?: string | null;
	} = $props();

	/** How each type is stored, and what it can be linked to */
	const AS: Record<LogKind, { kind: FreeKind; links: FreeLink['kind'][]; name: string }> = {
		'warm-up': { kind: 'exercise', links: [], name: 'Warm-up' },
		technique: { kind: 'skill', links: ['skill'], name: 'Technique' },
		song: { kind: 'song', links: ['song'], name: 'Song' },
		songwriting: { kind: 'songwriting', links: ['song'], name: 'Songwriting' }
	};

	const uid = $props.id();
	let open = $state(false);
	/** Ids for this entry, fixed when it's opened, so a retry can't log it twice */
	let ids = { sessionId: '', itemId: '' };
	let type = $state<LogKind>('song');
	let label = $state('');
	let link = $state<FreeLink | null>(null);
	let minutes = $state<number | null>(null);
	let day = $state('');
	let today = $state('');
	let saving = $state(false);
	let problem = $state<string | null>(null);

	function start() {
		ids = { sessionId: crypto.randomUUID(), itemId: crypto.randomUUID() };
		today = dayKey(new Date());
		day = today;
		label = '';
		link = null;
		minutes = null;
		problem = null;
		done = null;
		open = true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		const count = Number(minutes);
		if (!Number.isInteger(count) || count < 1 || count > MAX_FREE_MINUTES) {
			problem = `Minutes are a whole number, 1 to ${MAX_FREE_MINUTES}.`;
			return;
		}
		const seconds = count * 60;
		const startedAt = startOfAddedTime(day, seconds, Date.now());
		if (startedAt === null) {
			problem = 'Pick a day up to today.';
			return;
		}
		const name = link ? link.title : label.trim() || AS[type].name;
		saving = true;
		problem = null;
		const ok = await logFreePlay({
			...ids,
			label: name,
			link,
			seconds,
			startedAt,
			kind: AS[type].kind
		});
		saving = false;
		if (!ok) {
			problem = "Couldn't log that. Check you're online and try again.";
			return;
		}
		open = false;
		const when =
			day === today
				? 'today'
				: new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
						weekday: 'short',
						month: 'short',
						day: 'numeric'
					});
		done = `Logged ${formatPracticeTime(seconds)}, ${name}, ${when}.`;
		onlogged?.(type);
		await invalidateAll();
	}
</script>

<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
	{@render heading?.()}
	{#if !open}
		<button
			type="button"
			onclick={start}
			class="focus-live inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-surface-300 px-3 text-sm font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700"
		>
			<span aria-hidden="true">+</span> Add time
		</button>
	{/if}
</div>
{#if done && !open}
	<p role="status" class="mt-1 text-sm text-surface-600 dark:text-surface-300">{done}</p>
{/if}

{#if open}
	<form
		onsubmit={save}
		aria-label="Add time"
		class="mt-2 space-y-3 rounded-xl border border-surface-200 bg-surface-50 p-4 dark:border-surface-700 dark:bg-surface-800"
	>
		<p class="text-sm text-surface-600 dark:text-surface-300">
			Time the app didn't see: playing away from it, or writing.
		</p>
		<div role="group" aria-labelledby="{uid}-type" class="space-y-1">
			<span id="{uid}-type" class={fieldLabel}>Type</span>
			<div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
				{#each LOG_KINDS as each (each)}
					<button
						type="button"
						aria-pressed={type === each}
						onclick={() => (type = each)}
						class="focus-live flex min-h-10 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-medium transition-colors duration-150 {type ===
						each
							? 'border-accent-500 bg-accent-50 text-surface-900 dark:border-accent-400 dark:bg-surface-700 dark:text-surface-100'
							: 'border-surface-300 text-surface-600 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-700'}"
					>
						<span class="h-2.5 w-2.5 shrink-0 rounded-sm {KIND_TONES[each]}" aria-hidden="true"
						></span>
						{AS[each].name}
					</button>
				{/each}
			</div>
		</div>
		<FreePlayName
			bind:label
			bind:link
			kinds={AS[type].links}
			name={type === 'songwriting' ? 'What you wrote' : 'What you worked on'}
		/>
		<div class="flex flex-wrap items-end gap-3">
			<label class="block w-28">
				<span class={fieldLabel}>Minutes</span>
				<input
					type="number"
					inputmode="numeric"
					min="1"
					max={MAX_FREE_MINUTES}
					required
					bind:value={minutes}
					class="{field} mt-1"
				/>
			</label>
			<label class="block w-44">
				<span class={fieldLabel}>Day</span>
				<input type="date" max={today} required bind:value={day} class="{field} mt-1" />
			</label>
			<div class="ml-auto flex gap-2">
				<button type="button" class={secondaryButton} onclick={() => (open = false)}>
					Cancel
				</button>
				<button type="submit" class={primaryButton} disabled={saving}>
					{saving ? 'Logging…' : 'Log it'}
				</button>
			</div>
		</div>
		{#if problem}
			<p role="alert" class="text-sm text-danger-700 dark:text-danger-300">{problem}</p>
		{/if}
	</form>
{/if}
