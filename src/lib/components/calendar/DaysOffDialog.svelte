<script lang="ts">
	import { field, fieldLabel, primaryButton } from '#lib/components/practice/practiceStyles.js';

	let {
		onsave
	}: {
		onsave: (fields: { from: string; to: string; note: string }) => Promise<string | null>;
	} = $props();

	const uid = $props.id();

	let dialogEl = $state<HTMLDialogElement>();
	let from = $state('');
	let to = $state('');
	let note = $state('');
	let error = $state('');
	let busy = $state(false);

	export function open(o: { from: string }) {
		from = o.from;
		to = o.from;
		note = '';
		error = '';
		busy = false;
		dialogEl?.showModal();
	}

	// Moving the first day past the last takes the last along
	function setFrom(value: string) {
		from = value;
		if (to < from) to = from;
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (busy || !from) return;
		busy = true;
		const err = await onsave({ from, to: to || from, note });
		busy = false;
		if (err) {
			error = err;
			return;
		}
		dialogEl?.close();
	}
</script>

<dialog
	bind:this={dialogEl}
	aria-labelledby="{uid}-title"
	class="m-auto w-full max-w-md rounded-xl border border-surface-200 bg-surface-50 p-0 shadow-xl backdrop:bg-black/50 dark:border-surface-700 dark:bg-surface-800"
>
	<form class="flex flex-col gap-4 p-6" onsubmit={handleSubmit}>
		<div>
			<h3
				id="{uid}-title"
				class="font-display text-lg font-semibold text-surface-900 dark:text-surface-100"
			>
				Days you can't make
			</h3>
			<p class="mt-1 text-sm text-surface-500 dark:text-surface-300">
				The band sees you're out. Any day you don't mark, they'll take it you're free.
			</p>
		</div>

		<div class="grid grid-cols-2 gap-3">
			<label class="block">
				<span class={fieldLabel}>From</span>
				<input
					type="date"
					required
					value={from}
					onchange={(e) => setFrom(e.currentTarget.value)}
					class="{field} mt-1"
				/>
			</label>
			<label class="block">
				<span class={fieldLabel}>To</span>
				<input type="date" required min={from} bind:value={to} class="{field} mt-1" />
			</label>
		</div>

		<label class="block">
			<span class={fieldLabel}>Why? <span class="font-normal">(optional)</span></span>
			<input
				type="text"
				bind:value={note}
				maxlength="200"
				placeholder="Holiday, work, wedding"
				class="{field} mt-1"
			/>
		</label>

		{#if error}
			<p role="alert" class="text-sm text-danger-600 dark:text-danger-300">{error}</p>
		{/if}

		<div class="flex justify-end gap-3">
			<button
				type="button"
				disabled={busy}
				class="rounded-lg px-4 py-2 text-sm font-medium text-surface-600 hover:text-surface-800 dark:text-surface-300 dark:hover:text-surface-200"
				onclick={() => dialogEl?.close()}
			>
				Cancel
			</button>
			<button type="submit" disabled={busy || !from} class="{primaryButton} text-sm">
				Mark as out
			</button>
		</div>
	</form>
</dialog>
