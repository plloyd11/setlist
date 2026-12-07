<script lang="ts">
	import { panel, panelRows, sectionHeading } from '#lib/components/practice/practiceStyles.js';
	import { outSpans, spanTitle, type OutDay, type OutSpan } from '#lib/utils/calendar.js';

	let {
		days,
		onremove
	}: {
		/** Your own days off from today on */
		days: OutDay[];
		onremove: (span: OutSpan) => void;
	} = $props();

	const uid = $props.id();
	let spans = $derived(outSpans(days));
</script>

<section aria-labelledby="{uid}-title">
	<h2 id="{uid}-title" class={sectionHeading}>Your days off</h2>

	{#if spans.length === 0}
		<p class="mt-0.5 text-sm text-surface-500 dark:text-surface-300">
			None marked, so the band takes it you're free.
		</p>
	{:else}
		<ul class="mt-2 {panel} {panelRows} overflow-hidden" data-testid="your-days-off">
			{#each spans as span (span.from)}
				<li class="flex min-h-11 items-center gap-3 px-4 py-2">
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-medium text-surface-900 dark:text-surface-100">
							{spanTitle(span.from, span.to)}
						</span>
						{#if span.note}
							<span class="block truncate text-xs text-surface-500 dark:text-surface-300">
								{span.note}
							</span>
						{/if}
					</span>
					<button
						type="button"
						aria-label="Free up {spanTitle(span.from, span.to)}"
						onclick={() => onremove(span)}
						class="focus-live rounded-md px-2 py-1 text-sm font-medium text-surface-600 transition-colors duration-150 hover:bg-surface-100 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-700 dark:hover:text-surface-100"
					>
						Remove
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</section>
