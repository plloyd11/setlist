<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import EventRow from '#lib/components/dashboard/EventRow.svelte';
	import { panel, panelRows } from '#lib/components/practice/practiceStyles.js';
	import Digits from '#lib/components/ui/Digits.svelte';
	import TrackCard from '#lib/components/tracks/TrackCard.svelte';
	import { formatDuration, formatRunTime } from '#lib/utils/duration.js';
	import { formatGigDate, gigCountdown, rememberTimeZone } from '#lib/utils/gigDate.js';

	let { data } = $props();

	let bandId = $derived(data.band.id);

	onMount(() => {
		// Tell the server which day it is here, or tonight's gig is gone by a US evening
		if (rememberTimeZone(data.timeZone)) void invalidateAll();
	});

	const countdownLabel = (gigDate: string) => gigCountdown(gigDate, data.today);
	const gigDateLabel = formatGigDate;

	let hero = $derived(data.hero);
	let heroDiff = $derived(hero?.target_seconds ? hero.totalSeconds - hero.target_seconds : null);
</script>

<svelte:head>
	<title>{data.band.name} · Setlist</title>
</svelte:head>

<div class="page-frame">
	{#if hero}
		<!-- The band's gig board: same instrument idiom as the dashboard hero,
		     scoped to this band. The countdown is the page's chromatic peak. -->
		<a
			href="/bands/{bandId}/setlists/{hero.id}"
			class="board-enter focus-live block rounded-xl border border-surface-200 bg-surface-50 p-6 transition-colors hover:border-surface-300 md:p-8 dark:border-surface-800 dark:bg-surface-900 dark:hover:border-surface-700"
		>
			<!-- Stack until lg: five readings + a long set name can't share a row
			     sooner, and a marquee wraps — it never ellipsizes -->
			<div class="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
				<!-- Gig identity -->
				<div class="min-w-0">
					<p class="text-label text-surface-500 uppercase dark:text-surface-300">
						{data.heroIsUpcoming ? 'Next gig' : 'Latest set'}
					</p>
					<h1
						class="mt-1 line-clamp-2 font-display text-3xl text-balance text-surface-900 md:text-4xl dark:text-surface-50"
					>
						{hero.name}
					</h1>
					<p class="mt-1 text-sm text-surface-500 dark:text-surface-300">
						{#if hero.venue || hero.gig_date}
							{#if hero.venue}{hero.venue}{/if}
							{#if hero.venue && hero.gig_date}&nbsp;&middot;&nbsp;{/if}
							{#if hero.gig_date}{gigDateLabel(hero.gig_date)}{/if}
						{:else if hero.songCount === 0}
							Empty set. Open it and drag songs in.
						{:else}
							No gig booked yet. Open the set to pick a date.
						{/if}
					</p>
					{#if hero.share_token}
						<span
							class="mt-3 inline-block rounded-full bg-accent-100 px-2.5 py-0.5 text-xs font-medium text-accent-800 shadow-glow-accent dark:bg-accent-900/40 dark:text-accent-300"
						>
							Sharing on
						</span>
					{/if}
				</div>

				<!-- Instrument readings — wrap as whole cells on narrow screens
				     instead of pushing the last reading off the viewport -->
				<div class="flex shrink-0 flex-wrap items-end gap-x-5 gap-y-4 md:items-center md:gap-x-8">
					{#if data.heroIsUpcoming && hero.gig_date}
						<div class="basis-full md:basis-auto md:text-center">
							<p class="text-label text-surface-500 uppercase dark:text-surface-300">Countdown</p>
							<p
								class="font-display text-2xl font-bold whitespace-nowrap text-accent-600 md:text-3xl dark:text-accent-hot"
							>
								{countdownLabel(hero.gig_date)}
							</p>
						</div>
					{/if}
					<div class="md:text-center">
						<p class="text-label text-surface-500 uppercase dark:text-surface-300">Total</p>
						<p
							class="font-display text-2xl font-bold md:text-3xl {data.heroIsUpcoming
								? 'text-surface-900 dark:text-surface-100'
								: 'text-accent-600 dark:text-accent-hot'}"
						>
							{formatDuration(hero.totalSeconds)}
						</p>
					</div>
					{#if hero.target_seconds}
						<div class="md:text-center">
							<p class="text-label text-surface-500 uppercase dark:text-surface-300">Target</p>
							<p
								class="font-display text-2xl font-bold text-surface-900 md:text-3xl dark:text-surface-100"
							>
								{formatDuration(hero.target_seconds)}
							</p>
						</div>
						{#if heroDiff !== null && heroDiff !== 0}
							<div class="md:text-center">
								<p class="text-label text-surface-500 uppercase dark:text-surface-300">Diff</p>
								<p
									class="text-lg leading-8 font-bold md:leading-9 {heroDiff > 0
										? 'text-danger-600 dark:text-danger-300'
										: 'text-success-600 dark:text-success-300'}"
								>
									{heroDiff > 0 ? '+' : '-'}{formatDuration(Math.abs(heroDiff))}
								</p>
							</div>
						{/if}
					{/if}
					<div class="md:text-center">
						<p class="text-label text-surface-500 uppercase dark:text-surface-300">Songs</p>
						<p
							class="font-display text-2xl font-bold text-surface-900 md:text-3xl dark:text-surface-100"
						>
							{hero.songCount}
						</p>
					</div>
				</div>
			</div>
		</a>
	{:else}
		<!-- No sets in this band yet: the board's silhouette, not yet powered on -->
		{@const hasSongs = data.songCount > 0}
		<div
			class="board-enter rounded-xl border border-surface-200 bg-surface-50 p-6 md:p-8 dark:border-surface-800 dark:bg-surface-900"
		>
			<div class="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
				<div class="min-w-0">
					<p class="text-label text-surface-500 uppercase dark:text-surface-300">
						Nothing on the board yet
					</p>
					<h1 class="mt-1 font-display text-3xl text-surface-900 md:text-4xl dark:text-surface-50">
						Build {data.band.name}'s first set
					</h1>
					<p class="mt-1 max-w-md text-sm text-surface-500 dark:text-surface-300">
						{hasSongs
							? `${data.songCount} shared ${data.songCount === 1 ? 'song is' : 'songs are'} ready. Drag them into a set and watch the total close on your gig time.`
							: 'Share songs to the band library first, then drag them into a set everyone can see.'}
					</p>
				</div>

				<!-- Unpowered readings: what the board shows once a set exists -->
				<div class="flex shrink-0 items-end gap-5 md:items-center md:gap-8" aria-hidden="true">
					<div class="md:text-center">
						<p class="text-label text-surface-400 uppercase dark:text-surface-500">Total</p>
						<p
							class="font-display text-2xl font-bold text-surface-300 md:text-3xl dark:text-surface-600"
						>
							--:--
						</p>
					</div>
					<div class="md:text-center">
						<p class="text-label text-surface-400 uppercase dark:text-surface-500">Target</p>
						<p
							class="font-display text-2xl font-bold text-surface-300 md:text-3xl dark:text-surface-600"
						>
							--:--
						</p>
					</div>
					<div class="md:text-center">
						<p
							class="text-label uppercase {hasSongs
								? 'text-surface-500 dark:text-surface-300'
								: 'text-surface-400 dark:text-surface-500'}"
						>
							Songs
						</p>
						<p
							class="font-display text-2xl font-bold md:text-3xl {hasSongs
								? 'text-surface-900 dark:text-surface-100'
								: 'text-surface-300 dark:text-surface-600'}"
						>
							{data.songCount}
						</p>
					</div>
				</div>
			</div>
			<div class="mt-6 border-t border-surface-200 pt-5 dark:border-surface-800">
				<a
					href={hasSongs ? `/bands/${bandId}/setlists?new` : `/bands/${bandId}/songs`}
					class="focus-live inline-flex items-center justify-center rounded-lg bg-accent-500 px-5 py-3 text-sm font-semibold text-white shadow-glow-accent transition-colors hover:bg-accent-600"
				>
					{hasSongs ? 'Start the set' : 'Share songs with the band'}
				</a>
			</div>
		</div>
	{/if}

	<!-- What's next on the calendar: practices, gigs, anything booked -->
	<section class="mt-10" data-testid="band-coming-up">
		<div class="flex items-baseline justify-between">
			<h2 class="font-display text-lg text-surface-900 dark:text-surface-100">Coming up</h2>
			<a
				href="/bands/{bandId}/calendar"
				class="hit-44 focus-live rounded text-sm font-medium text-accent-600 hover:underline dark:text-accent-300"
			>
				Open calendar
			</a>
		</div>
		{#if data.comingUp.length > 0}
			<ul class="mt-3 {panel} {panelRows} overflow-hidden">
				{#each data.comingUp as item (item.id)}
					<li><EventRow {item} today={data.today} showBand={false} /></li>
				{/each}
			</ul>
		{:else}
			<p class="mt-3 text-sm text-surface-500 dark:text-surface-300">
				Nothing booked.
				<a
					href="/bands/{bandId}/calendar"
					class="focus-live rounded font-medium text-accent-600 hover:underline dark:text-accent-300"
				>
					Open the calendar
				</a>
				to add a practice or a gig, and mark the days you can't make.
			</p>
		{/if}
	</section>

	{#if data.recent.length > 0}
		<section class="mt-10">
			<div class="flex items-baseline justify-between">
				<h2 class="font-display text-lg text-surface-900 dark:text-surface-100">Recent setlists</h2>
				<a
					href="/bands/{bandId}/setlists"
					class="hit-44 focus-live rounded text-sm font-medium text-accent-600 hover:underline dark:text-accent-300"
				>
					All setlists
				</a>
			</div>
			<ul
				class="mt-3 divide-y divide-surface-200 border-y border-surface-200 dark:divide-surface-800 dark:border-surface-800"
			>
				{#each data.recent as s (s.id)}
					<li>
						<a
							href="/bands/{bandId}/setlists/{s.id}"
							class="focus-live -mx-2 flex items-center justify-between gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-surface-100 dark:hover:bg-surface-900"
						>
							<div class="min-w-0">
								<p
									class="truncate font-display font-semibold text-surface-900 dark:text-surface-100"
								>
									{s.name}
								</p>
								{#if s.venue || s.gig_date}
									<p class="truncate text-xs text-surface-500 dark:text-surface-300">
										{#if s.venue}{s.venue}{/if}
										{#if s.venue && s.gig_date}&nbsp;&middot;&nbsp;{/if}
										{#if s.gig_date}{gigDateLabel(s.gig_date)}{/if}
									</p>
								{/if}
							</div>
							<div class="flex shrink-0 items-center gap-5 text-right">
								<span class="text-xs text-surface-500 dark:text-surface-300">
									{s.songCount}
									{s.songCount === 1 ? 'song' : 'songs'}
								</span>
								<span class="w-14 text-sm font-semibold text-surface-900 dark:text-surface-100">
									<Digits value={formatDuration(s.totalSeconds)} />
								</span>
							</div>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<!-- Demos: the band's work-in-progress shelf -->
	<section class="mt-10">
		<div class="flex items-baseline justify-between">
			<h2 class="font-display text-lg text-surface-900 dark:text-surface-100">Demos</h2>
			{#if data.tracks.length > 0}
				<a
					href="/bands/{bandId}/demos"
					class="hit-44 focus-live rounded text-sm font-medium text-accent-600 hover:underline dark:text-accent-300"
				>
					All demos
				</a>
			{/if}
		</div>
		{#if data.tracks.length > 0}
			<div class="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each data.tracks as track (track.id)}
					<TrackCard {track} basePath="/bands/{bandId}/demos" />
				{/each}
			</div>
		{:else}
			<p class="mt-3 text-sm text-surface-500 dark:text-surface-300">
				No demos yet.
				<a
					href="/bands/{bandId}/demos"
					class="focus-live rounded font-medium text-accent-600 hover:underline dark:text-accent-300"
				>
					Upload a rough mix
				</a>
				and the band can leave timestamped comments on the waveform.
			</p>
		{/if}
	</section>

	<!-- Band pulse + quick actions: one weighted row, not a stat-card grid -->
	<section class="mt-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
		<p class="text-sm text-surface-500 dark:text-surface-300">
			<span class="font-display font-semibold text-surface-900 dark:text-surface-100">
				{data.songCount}
				{data.songCount === 1 ? 'shared song' : 'shared songs'}
			</span>
			{#if data.songCount > 0}
				&middot; {formatRunTime(data.librarySeconds)} of music
			{/if}
			&middot; {data.memberCount}
			{data.memberCount === 1 ? 'member' : 'members'}
		</p>
		<div class="flex flex-wrap gap-3">
			<a
				href="/bands/{bandId}/setlists?new"
				class="hit-44 focus-live rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-600"
			>
				New setlist
			</a>
			<a
				href="/bands/{bandId}/songs"
				class="hit-44 focus-live rounded-lg px-4 py-2 text-sm font-medium text-surface-600 transition-colors hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-800"
			>
				Share songs
			</a>
			<a
				href="/bands/{bandId}/settings#members"
				class="hit-44 focus-live rounded-lg px-4 py-2 text-sm font-medium text-surface-600 transition-colors hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-800"
			>
				Invite members
			</a>
		</div>
	</section>
</div>

<style>
	.board-enter {
		animation: board-rise 400ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
	}
	@keyframes board-rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.board-enter {
			animation: none;
		}
	}
</style>
