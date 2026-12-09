<script lang="ts">
	import { applyAction, enhance } from '$app/forms';
	import { field, fieldLabel, primaryButton } from '#lib/components/practice/practiceStyles.js';

	/**
	 * Moves a personal set to one of your bands. The page's own ?/moveToBand shares the
	 * songs the band doesn't have yet, moves the set, and sends you to the band's page for it.
	 */
	let { bands }: { bands: { id: string; name: string }[] } = $props();

	const uid = $props.id();
	let dialogEl = $state<HTMLDialogElement>();
	let bandId = $state('');
	let error = $state('');
	let busy = $state(false);

	export function open() {
		bandId = bands.length === 1 ? bands[0].id : '';
		error = '';
		busy = false;
		dialogEl?.showModal();
	}

	let bandName = $derived(bands.find((band) => band.id === bandId)?.name);
</script>

<dialog
	bind:this={dialogEl}
	aria-labelledby="{uid}-title"
	class="m-auto w-full max-w-md rounded-xl border border-surface-200 bg-surface-50 p-0 shadow-xl backdrop:bg-black/50 dark:border-surface-700 dark:bg-surface-800"
>
	<form
		method="POST"
		action="?/moveToBand"
		class="flex flex-col gap-4 p-6"
		use:enhance={() => {
			busy = true;
			error = '';
			return async ({ result }) => {
				busy = false;
				if (result.type === 'failure') {
					error = String(result.data?.error ?? 'Could not move the set. Try again.');
				} else if (result.type === 'error') {
					error = 'Could not move the set. Try again.';
				} else {
					dialogEl?.close();
					await applyAction(result);
				}
			};
		}}
	>
		<h3
			id="{uid}-title"
			class="font-display text-lg font-semibold text-surface-900 dark:text-surface-100"
		>
			Move to a band
		</h3>
		<p class="text-sm text-surface-600 dark:text-surface-300">
			The set becomes the band's, so everyone in it can open, change and rehearse it. Any of your
			songs in it that the band doesn't have yet are shared with the band too. They stay yours, and
			edits still sync.
		</p>

		<label class="block">
			<span class={fieldLabel}>Band</span>
			<select name="band_id" required bind:value={bandId} class="{field} mt-1">
				{#if bands.length > 1}
					<option value="" disabled>Choose a band</option>
				{/if}
				{#each bands as band (band.id)}
					<option value={band.id}>{band.name}</option>
				{/each}
			</select>
		</label>

		{#if error}
			<p role="alert" class="text-sm text-danger-600 dark:text-danger-300">{error}</p>
		{/if}

		<div class="flex justify-end gap-3">
			<button
				type="button"
				disabled={busy}
				class="focus-live min-h-11 rounded-lg px-4 text-sm font-medium text-surface-600 hover:text-surface-800 dark:text-surface-300 dark:hover:text-surface-200"
				onclick={() => dialogEl?.close()}
			>
				Cancel
			</button>
			<button type="submit" disabled={busy || !bandId} class="{primaryButton} text-sm">
				{busy ? 'Moving…' : bandName ? `Move to ${bandName}` : 'Move'}
			</button>
		</div>
	</form>
</dialog>
