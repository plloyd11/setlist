<script lang="ts">
	import { KIND_CHIPS } from '#lib/components/calendar/shared.js';
	import { KIND_NAMES, formatEventTime } from '#lib/utils/calendar.js';
	import { formatGigDate, gigCountdown } from '#lib/utils/gigDate.js';
	import { joinDetails, type CalendarItem } from './shared.js';

	let {
		item,
		today,
		showBand
	}: {
		item: CalendarItem;
		today: string;
		/** Worth saying only when there's more than one band */
		showBand: boolean;
	} = $props();

	let details = $derived(
		joinDetails([formatEventTime(item.time), item.location, showBand && item.bandName])
	);
</script>

<!-- Coming-up's shape: the date leads, then what it is -->
<a
	href={item.href}
	class="focus-inset flex min-h-12 items-center gap-3 px-4 py-2 transition-[background-color] duration-150 hover:bg-surface-100 dark:hover:bg-surface-700/50"
>
	<div class="w-20 shrink-0">
		<p class="text-sm font-medium whitespace-nowrap text-surface-900 dark:text-surface-100">
			{formatGigDate(item.date)}
		</p>
		<p class="text-xs text-surface-500 dark:text-surface-300">
			{item.date === today ? 'Today' : gigCountdown(item.date, today)}
		</p>
	</div>
	<div class="min-w-0 flex-1">
		<p class="flex items-center gap-1.5">
			<!-- No chip when it would only say the name again ("Practice", "Practice") -->
			{#if item.label !== KIND_NAMES[item.kind]}
				<span
					class="shrink-0 rounded-full px-1.5 py-px text-[0.6875rem] font-medium {KIND_CHIPS[
						item.kind
					]}"
				>
					{KIND_NAMES[item.kind]}
				</span>
			{/if}
			<span class="truncate text-sm font-medium text-surface-900 dark:text-surface-100">
				{item.label}
			</span>
		</p>
		{#if details}
			<p class="truncate text-xs text-surface-500 dark:text-surface-300">{details}</p>
		{/if}
	</div>
</a>
