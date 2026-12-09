<script lang="ts">
	import Digits from '#lib/components/ui/Digits.svelte';
	import { onDestroy } from 'svelte';
	import { deserialize } from '$app/forms';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import { formatDuration } from '#lib/utils/duration.js';

	let {
		lengthSeconds,
		isShared,
		onrun,
		onapplied
	}: {
		lengthSeconds: number;
		/** Changing this song reaches someone else's library or a band's totals */
		isShared: boolean;
		onrun?: (seconds: number) => void;
		onapplied?: (seconds: number, previous: number) => void;
	} = $props();

	let elapsed = $state(0);
	let running = $state(false);
	let measured = $state<number | null>(null);
	let error = $state('');
	let confirmDialog: ConfirmDialog;
	let startedAt = 0;
	let timer: ReturnType<typeof setInterval> | null = null;

	function clear() {
		if (timer) clearInterval(timer);
		timer = null;
	}
	onDestroy(clear);

	function toggle() {
		error = '';
		if (running) {
			clear();
			running = false;
			measured = Math.max(1, Math.round(elapsed));
			onrun?.(measured);
		} else {
			measured = null;
			elapsed = 0;
			startedAt = Date.now();
			timer = setInterval(() => (elapsed = (Date.now() - startedAt) / 1000), 250);
			running = true;
		}
	}

	async function apply() {
		if (measured === null) return;
		const seconds = measured;
		if (
			isShared &&
			!(await confirmDialog.confirm(
				'Change this song for everyone?',
				`This song is shared. Changing it to ${formatDuration(seconds)} also changes the owner's library, your bandmates' totals, and every set it's in.`,
				{ confirmLabel: 'Change it', destructive: false }
			))
		) {
			return;
		}
		const previous = lengthSeconds;
		const body = new FormData();
		body.set('seconds', String(seconds));
		body.set('expected', String(previous));
		try {
			const response = await fetch('?/applyLength', { method: 'POST', body });
			const result = deserialize(await response.text());
			if (result.type === 'success') {
				onapplied?.(seconds, previous);
				measured = null;
			} else if (response.status === 409) {
				error = 'Someone changed this song while you were playing. Reload to see the new length.';
			} else {
				error = "Couldn't update the length. Try again.";
			}
		} catch {
			error = "Couldn't update the length. Try again.";
		}
	}
</script>

<!-- One quiet row: it's the song's length, not a second practice clock. The stopwatch only
     shows while a run is being timed, and a run that differs offers to become the length. -->
<section
	aria-label="Song length"
	class="rounded-xl border border-surface-200 bg-surface-50 px-4 py-2 dark:border-surface-700 dark:bg-surface-800"
>
	<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
		<p class="flex min-w-0 items-center gap-1.5 text-sm text-surface-600 dark:text-surface-300">
			{#if running}
				<span
					class="h-1.5 w-1.5 shrink-0 rounded-full bg-neon-600 shadow-glow-neon dark:bg-neon-400"
					aria-hidden="true"
				></span>
				<span class="sr-only">Timing a run:</span>
				<span role="timer" class="font-medium text-surface-900 dark:text-surface-100">
					<Digits value={formatDuration(Math.floor(elapsed))} />
				</span>
			{:else if measured !== null}
				<span>
					Ran <span class="font-medium text-surface-900 dark:text-surface-100"
						>{formatDuration(measured)}</span
					>
					· {measured === lengthSeconds
						? 'matches the listing'
						: `listed ${formatDuration(lengthSeconds)}`}
				</span>
			{:else}
				<span>
					Length <span class="font-medium text-surface-900 dark:text-surface-100"
						>{formatDuration(lengthSeconds)}</span
					>
				</span>
			{/if}
		</p>
		<div class="flex shrink-0 items-center gap-2">
			{#if measured !== null && measured !== lengthSeconds && !running}
				<button
					type="button"
					onclick={apply}
					class="focus-live min-h-11 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
				>
					Use {formatDuration(measured)}
				</button>
			{/if}
			<button
				type="button"
				onclick={toggle}
				aria-pressed={running}
				class="focus-live min-h-11 rounded-lg px-3 text-sm font-medium text-surface-600 hover:bg-surface-100 hover:text-surface-800 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100"
			>
				{running ? 'Stop timing' : 'Time a run'}
			</button>
		</div>
	</div>
	{#if error}
		<p role="alert" class="mt-1 text-sm text-danger-600 dark:text-danger-300">{error}</p>
	{/if}
</section>

<ConfirmDialog bind:this={confirmDialog} />
