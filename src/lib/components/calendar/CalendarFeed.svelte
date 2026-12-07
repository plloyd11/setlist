<script lang="ts">
	import {
		field,
		secondaryButton,
		sectionHeading
	} from '#lib/components/practice/practiceStyles.js';

	let {
		token,
		origin,
		oncreate,
		onreset
	}: {
		token: string | null;
		/** This site, so the link works wherever it's pasted */
		origin: string;
		oncreate: () => Promise<void>;
		onreset: () => Promise<void>;
	} = $props();

	const uid = $props.id();

	let busy = $state(false);
	let copied = $state(false);

	let url = $derived(token ? `${origin}/share/calendar/${token}.ics` : null);
	// Apple Calendar and Outlook subscribe from a webcal link; Google takes the https one
	let webcal = $derived(url ? url.replace(/^https?:/, 'webcal:') : null);

	async function run(task: () => Promise<void>) {
		if (busy) return;
		busy = true;
		await task();
		busy = false;
	}

	async function copy() {
		if (!url) return;
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// No clipboard (an insecure origin): the field is there to copy from by hand
		}
	}
</script>

<section aria-labelledby="{uid}-title">
	<h2 id="{uid}-title" class={sectionHeading}>Subscribe</h2>
	<p class="mt-0.5 max-w-prose text-sm text-surface-500 dark:text-surface-300">
		Gigs and practices in Google, Apple or Outlook calendar, kept up to date.
	</p>

	{#if url && webcal}
		<label class="mt-3 block" for="{uid}-url">
			<span class="sr-only">Your link to this calendar</span>
		</label>
		<input
			id="{uid}-url"
			type="text"
			readonly
			value={url}
			onfocus={(e) => e.currentTarget.select()}
			class="{field} font-mono text-xs"
			data-testid="feed-url"
		/>
		<div class="mt-2 flex flex-wrap gap-2">
			<button type="button" class="{secondaryButton} flex-1" onclick={copy}>
				{copied ? 'Copied' : 'Copy link'}
			</button>
			<a
				href={webcal}
				class="{secondaryButton} hit-44 inline-flex flex-1 items-center justify-center"
			>
				Open in Calendar
			</a>
		</div>
		<p class="mt-2 text-xs text-surface-500 dark:text-surface-300">
			This link is yours. Anyone who has it can see the band's calendar, so if it gets out,
			<button
				type="button"
				disabled={busy}
				onclick={() => run(onreset)}
				class="focus-live rounded font-medium text-accent-600 underline-offset-2 hover:underline dark:text-accent-300"
			>
				reset it</button
			>.
		</p>
	{:else}
		<button
			type="button"
			disabled={busy}
			class="{secondaryButton} mt-3 w-full"
			onclick={() => run(oncreate)}
		>
			Get a subscribe link
		</button>
	{/if}
</section>
