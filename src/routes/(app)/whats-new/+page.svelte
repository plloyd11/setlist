<script lang="ts">
	import { onMount } from 'svelte';
	import { RELEASES } from '#lib/releases.js';
	import {
		CURRENT_RELEASE,
		changeGroups,
		formatReleaseDate,
		releasesSince
	} from '#lib/utils/releases.js';
	import { whatsNew } from '#lib/stores/whatsNew.svelte.js';
	import { panel, panelRows, sectionHeading } from '#lib/components/practice/practiceStyles.js';

	// What came out since the last visit here, worked out before this visit marks it read
	let fresh = $state(new Set<string>());
	onMount(() => {
		fresh = new Set(releasesSince(whatsNew.markSeen()).map((release) => release.version));
	});

	const chip = 'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium';
</script>

<svelte:head>
	<title>What's new · Setlist</title>
</svelte:head>

<div class="page-frame">
	<h1 class="font-display text-3xl text-surface-900 dark:text-surface-100">What's new</h1>
	<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
		You're on Setlist {CURRENT_RELEASE.version}. Every release so far, newest first.
	</p>

	<div
		class="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
	>
		<div class="min-w-0 divide-y divide-surface-200 dark:divide-surface-800">
			{#each RELEASES as release, i (release.version)}
				{@const id = `v${release.version}`}
				<article
					{id}
					aria-labelledby="{id}-version {id}-title"
					class="scroll-mt-6 py-8 first:pt-0 xl:grid xl:grid-cols-[11rem_minmax(0,1fr)] xl:gap-8"
					data-testid="release"
				>
					<!-- Led by its number, the way a cue is led by its moment -->
					<div class="flex flex-wrap items-baseline gap-x-3 gap-y-2 xl:flex-col xl:items-start">
						<p
							id="{id}-version"
							class="font-display text-2xl leading-none font-bold {i === 0
								? 'text-accent-600 dark:text-accent-hot'
								: 'text-surface-900 dark:text-surface-100'}"
						>
							{release.version}
						</p>
						<time datetime={release.date} class="text-sm text-surface-500 dark:text-surface-300">
							{formatReleaseDate(release.date)}
						</time>
						{#if i === 0 || fresh.has(release.version)}
							<span class="flex flex-wrap gap-1.5">
								{#if i === 0}
									<span
										class="{chip} bg-accent-50 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300"
									>
										Latest
									</span>
								{/if}
								{#if fresh.has(release.version)}
									<span
										class="{chip} border border-accent-500/40 text-accent-700 dark:border-accent-400/40 dark:text-accent-300"
									>
										New to you
									</span>
								{/if}
							</span>
						{/if}
					</div>

					<div class="mt-3 min-w-0 xl:mt-0">
						<h2
							id="{id}-title"
							class="font-display text-xl leading-tight font-semibold text-surface-900 dark:text-surface-100"
						>
							{release.title}
						</h2>
						{#if release.summary}
							<p class="mt-2 max-w-prose text-sm text-surface-600 dark:text-surface-300">
								{release.summary}
							</p>
						{/if}

						<div class="mt-5 max-w-prose space-y-5 text-sm">
							{#each changeGroups(release) as group (group.key)}
								<section aria-labelledby="{id}-{group.key}">
									<h3
										id="{id}-{group.key}"
										class="text-sm font-semibold text-surface-900 dark:text-surface-100"
									>
										{group.label}
									</h3>
									<ul class="mt-2 space-y-2">
										{#each group.items as item}
											<li class="flex gap-3 text-surface-600 dark:text-surface-300">
												<span
													aria-hidden="true"
													class="mt-[0.5em] h-1.5 w-1.5 shrink-0 rounded-full {group.key === 'new'
														? 'bg-accent-500 dark:bg-accent-400'
														: 'bg-surface-400 dark:bg-surface-500'}"
												></span>
												<span>{item}</span>
											</li>
										{/each}
									</ul>
								</section>
							{/each}
						</div>
					</div>
				</article>
			{/each}
		</div>

		<aside class="hidden min-w-0 flex-col gap-8 lg:flex" aria-label="Versions">
			<section>
				<h2 class={sectionHeading}>Versions</h2>
				<ul class="mt-3 {panel} {panelRows} overflow-hidden">
					{#each RELEASES as release (release.version)}
						<li>
							<a
								href="#v{release.version}"
								class="focus-inset flex min-h-10 items-center gap-3 px-4 py-1.5 text-sm transition-colors duration-150 hover:bg-surface-100 dark:hover:bg-surface-700/50"
							>
								<span class="w-12 shrink-0 font-medium text-surface-900 dark:text-surface-100">
									{release.version}
								</span>
								<span class="min-w-0 flex-1 truncate text-surface-600 dark:text-surface-300">
									{release.title}
								</span>
								{#if fresh.has(release.version)}
									<span class="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500">
										<span class="sr-only">New to you</span>
									</span>
								{/if}
							</a>
						</li>
					{/each}
				</ul>
			</section>

			<section>
				<h2 class={sectionHeading}>The numbers</h2>
				<p class="mt-2 text-sm text-surface-600 dark:text-surface-300">
					The last number goes up when a release only fixes things, the middle one when it adds
					something, and the first when Setlist becomes something more, as it did when Practice
					arrived in 2.0.
				</p>
			</section>
		</aside>
	</div>
</div>
