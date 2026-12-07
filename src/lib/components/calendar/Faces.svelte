<script lang="ts">
	import { initialOf, type CalendarMember } from './shared.js';

	let {
		people,
		max = 3,
		ring = 'ring-surface-50 dark:ring-surface-800'
	}: {
		people: CalendarMember[];
		max?: number;
		/** The surface behind, so each face is cut out of the one before */
		ring?: string;
	} = $props();
</script>

<!-- Who, by face, as on a reaction chip: decoration, so the cell's label says who -->
<span class="flex items-center" aria-hidden="true">
	{#each people.slice(0, max) as person, i (person.id)}
		{#if person.logoUrl}
			<img
				src={person.logoUrl}
				alt=""
				class="h-5 w-5 shrink-0 rounded-full object-cover ring-2 {ring} {i > 0 ? '-ml-1.5' : ''}"
			/>
		{:else}
			<span
				class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-200 text-[0.625rem] font-semibold text-surface-700 ring-2 dark:bg-surface-600 dark:text-surface-100 {ring} {i >
				0
					? '-ml-1.5'
					: ''}"
			>
				{initialOf(person.name)}
			</span>
		{/if}
	{/each}
	{#if people.length > max}
		<span class="ml-1 text-xs font-semibold text-surface-700 dark:text-surface-200">
			+{people.length - max}
		</span>
	{/if}
</span>
