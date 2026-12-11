<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshNotifications } from '#lib/stores/notifications.svelte.js';
	import type { EventNotificationDetail, EventNotificationKind } from '#lib/types/database.js';
	import { formatEventTime } from '#lib/utils/calendar.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { formatGigDate } from '#lib/utils/gigDate.js';
	import { UNNAMED_MEMBER, memberName } from '#lib/utils/memberName.js';
	import { timeAgo } from '#lib/utils/mentions.js';

	let { data, form } = $props();

	// What each kind did, written to follow the name: "numba 1 tagged you on Iron Teeth"
	const DID = {
		mention: 'tagged you on',
		reply: 'replied to you on',
		comment: 'commented on'
	} as const;

	const NOUN = { gig: 'gig', practice: 'practice', other: 'event' } as const;

	/** The calendar's news, to follow the name: "Sam moved the practice to Tue, Dec 15" */
	function eventHeadline(kind: EventNotificationKind, detail: EventNotificationDetail): string {
		const noun = NOUN[detail.kind];
		const date = formatGigDate(detail.starts_on);
		if (kind === 'event_added') return `added a ${noun} on ${date}`;
		if (kind === 'event_cancelled') return `called off the ${noun} on ${date}`;
		const moved =
			detail.was_starts_on !== detail.starts_on || detail.was_start_time !== detail.start_time;
		return moved ? `moved the ${noun} to ${date}` : `changed the ${noun} on ${date}`;
	}

	/** Under it: what, when and where, and on a move, when it was */
	function eventDetails(kind: EventNotificationKind, detail: EventNotificationDetail): string {
		const parts = [detail.title, formatEventTime(detail.start_time), detail.location];
		if (kind === 'event_moved' && detail.was_starts_on) {
			const wasTime = formatEventTime(detail.was_start_time);
			parts.push(`was ${formatGigDate(detail.was_starts_on)}${wasTime ? `, ${wasTime}` : ''}`);
		}
		return parts.filter(Boolean).join(' · ');
	}

	let unread = $derived(data.notifications.filter((n) => n.unread).length);
	let marking = $state(false);
</script>

<svelte:head>
	<title>Notifications · {data.band.name} · Setlist</title>
</svelte:head>

<div class="page-frame">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex items-baseline gap-3">
			<h1 class="font-display text-3xl text-surface-900 dark:text-surface-100">Notifications</h1>
			{#if unread > 0}
				<span class="text-sm text-surface-500 dark:text-surface-300">{unread} unread</span>
			{/if}
		</div>
		{#if unread > 0}
			<form
				method="POST"
				action="?/markAllRead"
				use:enhance={() => {
					marking = true;
					return async ({ update }) => {
						await update();
						marking = false;
						void refreshNotifications();
					};
				}}
			>
				<button
					type="submit"
					disabled={marking}
					class="focus-live min-h-11 rounded-lg border border-surface-300 px-4 text-sm font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 disabled:opacity-50 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700"
				>
					Mark all read
				</button>
			</form>
		{/if}
	</div>
	{#if form?.error}
		<p role="alert" class="mt-2 text-sm text-danger-600 dark:text-danger-300">{form.error}</p>
	{/if}

	{#if data.notifications.length === 0}
		<div
			class="mt-4 rounded-xl border border-surface-200 bg-surface-50 p-4 md:p-5 dark:border-surface-700 dark:bg-surface-800"
		>
			<p class="font-display text-xl text-surface-900 dark:text-surface-100">Nothing yet</p>
			<p class="mt-1 max-w-prose text-sm text-surface-500 dark:text-surface-300">
				When a bandmate comments on a demo, adds a riff to one, replies to you or tags you with an
				@, or books, moves or calls off something on the calendar, it shows up here.
			</p>
			<div class="mt-4 flex flex-wrap gap-2">
				<a
					href="/bands/{data.band.id}/demos"
					class="focus-live inline-flex min-h-11 items-center rounded-lg bg-accent-500 px-4 font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-accent-600"
				>
					Open demos
				</a>
				<a
					href="/bands/{data.band.id}/calendar"
					class="focus-live inline-flex min-h-11 items-center rounded-lg border border-surface-300 px-4 text-sm font-medium text-surface-700 transition-colors duration-150 hover:bg-surface-100 dark:border-surface-600 dark:text-surface-200 dark:hover:bg-surface-700"
				>
					Open calendar
				</a>
			</div>
		</div>
	{:else}
		<!-- Rows, not cards: hairlines on the page, as in the song library -->
		<ul
			class="mt-4 divide-y divide-surface-200 border-y border-surface-200 dark:divide-surface-800 dark:border-surface-800"
		>
			{#each data.notifications as item (item.id)}
				{@const who = memberName(item.actor)}
				<li>
					<a
						href={item.href}
						class="focus-inset flex gap-3 px-1 py-3.5 transition-[background-color] duration-150 hover:bg-surface-100 dark:hover:bg-surface-800/60"
					>
						<!-- The dot keeps its place when it's out, so read and unread rows line up -->
						<span class="mt-2.5 flex h-2 w-2 shrink-0 items-center justify-center">
							{#if item.unread}
								<span class="h-2 w-2 rounded-full bg-accent-500 dark:bg-accent-400">
									<span class="sr-only">Unread:</span>
								</span>
							{/if}
						</span>
						{#if item.actor?.logo_url}
							<img
								src={item.actor.logo_url}
								alt=""
								class="h-7 w-7 shrink-0 rounded-full object-cover"
							/>
						{:else}
							<span
								class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-100 text-xs font-semibold text-accent-700 dark:bg-surface-700 dark:text-surface-300"
								aria-hidden="true"
							>
								{who === UNNAMED_MEMBER ? '?' : who.charAt(0).toUpperCase()}
							</span>
						{/if}
						<span class="min-w-0 flex-1">
							<span
								class="flex flex-wrap items-baseline gap-x-2 text-sm {item.unread
									? 'text-surface-900 dark:text-surface-100'
									: 'text-surface-600 dark:text-surface-300'}"
							>
								<span>
									<span class="font-semibold">{who}</span>
									{#if item.type === 'event'}
										{eventHeadline(item.kind, item.detail)}
									{:else if item.type === 'riff'}
										added a riff to
										<span class="font-semibold">{item.demoTitle}</span>
									{:else}
										{DID[item.kind]}
										<span class="font-semibold">{item.demoTitle}</span>
									{/if}
								</span>
								<span class="text-xs text-surface-500 dark:text-surface-300">
									{timeAgo(item.createdAt)}
								</span>
							</span>
							{#if item.type === 'event'}
								{@const details = eventDetails(item.kind, item.detail)}
								{#if details}
									<span class="mt-0.5 block text-sm text-surface-600 dark:text-surface-300">
										{details}
									</span>
								{/if}
							{:else if item.type === 'riff'}
								<span class="mt-0.5 block truncate text-sm text-surface-600 dark:text-surface-300">
									{item.riffName}
								</span>
							{:else}
								<span class="mt-0.5 line-clamp-2 text-sm text-surface-600 dark:text-surface-300">
									{#if item.timestampSeconds !== null}
										<span
											class="mr-1 rounded bg-accent-100 px-1.5 py-0.5 text-xs font-semibold text-accent-800 dark:bg-accent-900/40 dark:text-accent-300"
										>
											{formatDuration(Math.round(item.timestampSeconds))}
										</span>
									{/if}
									{item.body}
								</span>
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
