<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import { sectionHeading } from '#lib/components/practice/practiceStyles.js';
	import RigCab from '#lib/components/rig/RigCab.svelte';
	import RigFileList from '#lib/components/rig/RigFileList.svelte';
	import RigHeader from '#lib/components/rig/RigHeader.svelte';
	import RigLevelBar from '#lib/components/rig/RigLevelBar.svelte';
	import RigModules from '#lib/components/rig/RigModules.svelte';
	import RigScope from '#lib/components/rig/RigScope.svelte';
	import RigStatusBar from '#lib/components/rig/RigStatusBar.svelte';
	import { fabLabel } from '#lib/components/rig/fab.js';
	import Digits from '#lib/components/ui/Digits.svelte';
	import { rig, type RigPreset } from '#lib/utils/rig.svelte.js';
	import { formatMeter } from '#lib/utils/rigFormat.js';
	import type { RigFile, RigFileKind } from '#lib/utils/rigStore.js';
	import { safeInternalPath } from '#lib/utils/safeRedirect.js';

	/**
	 * The rig's own page: the same engine as the panel on the practice screens, in a
	 * window laid out like a plugin's. A bar across the top, the display with the cab
	 * beside it, a row of knobs in the order the sound goes through them, and a line of
	 * readings. Under it, the library of models and IRs. It's dark in both themes, and
	 * frames itself rather than sitting in the page frame (DESIGN.md, The Rig Window).
	 */

	let confirmDialog: ConfirmDialog;

	onMount(() => {
		// The first rig screen of a visit syncs as it starts up. Coming back to this page
		// later checks the account again, for IRs added or removed on another device.
		const started = rig.ready;
		rig.init();
		if (started) void rig.sync();
		// This page is a panel as far as the app shell goes: no "Rig on" chip over it
		rig.panels += 1;
		return () => {
			rig.panels -= 1;
		};
	});

	// Opened from a practice screen, it knows the way back
	let backHref = $derived(safeInternalPath(page.url.searchParams.get('from'), ''));

	// Whose takes the Record unit keeps
	let owner = $derived((page.data.user?.id as string | undefined) ?? '');

	// Files dragged in from the desktop land in the library, wherever they're dropped
	let dropping = $state(false);
	let dragDepth = 0;

	function carriesFiles(e: DragEvent): boolean {
		return e.dataTransfer?.types.includes('Files') ?? false;
	}

	function handleDragEnter(e: DragEvent) {
		if (!carriesFiles(e)) return;
		dragDepth += 1;
		dropping = true;
	}

	function handleDragLeave(e: DragEvent) {
		if (!carriesFiles(e)) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) dropping = false;
	}

	function handleDragOver(e: DragEvent) {
		// Without this the browser opens the file instead of handing it over
		if (carriesFiles(e)) e.preventDefault();
	}

	function handleDrop(e: DragEvent) {
		if (!carriesFiles(e)) return;
		e.preventDefault();
		dragDepth = 0;
		dropping = false;
		const files = [...(e.dataTransfer?.files ?? [])];
		if (files.length > 0) void rig.addFiles(files);
	}

	async function removeFile(kind: RigFileKind, file: RigFile) {
		const rigs = rig.presets.filter((preset) =>
			kind === 'models'
				? preset.modelId === file.id || preset.pedalId === file.id
				: preset.setup.irId === file.id || preset.setup.irId2 === file.id
		).length;
		const message = [
			rig.isSynced(file)
				? "It's deleted from your account, so it goes from your other devices too."
				: "It's deleted from this browser.",
			file.source ? 'You can get it again from TONE3000.' : 'To get it back, add the file again.',
			rigs === 0
				? ''
				: rigs === 1
					? 'One saved rig uses it, and will carry on without it.'
					: `${rigs} saved rigs use it, and will carry on without it.`
		]
			.filter(Boolean)
			.join(' ');
		if (!(await confirmDialog.confirm(`Remove ${file.name}?`, message, { confirmLabel: 'Remove' })))
			return;
		await (kind === 'models' ? rig.removeModel(file.id) : rig.removeIr(file.id));
	}

	async function removePreset(preset: RigPreset) {
		const ok = await confirmDialog.confirm(
			`Remove ${preset.name}?`,
			'The saved rig goes. Its models and IRs stay in the library.',
			{ confirmLabel: 'Remove' }
		);
		if (ok) rig.removePreset(preset.id);
	}

	/** What's gone wrong, and anything worth knowing about a loaded model */
	let notes = $derived(
		[...new Set([rig.modelNote, rig.pedalNote])].filter((note) => note !== null)
	);
</script>

<svelte:head>
	<title>Rig · Setlist</title>
</svelte:head>

<svelte:window
	ondragenter={handleDragEnter}
	ondragleave={handleDragLeave}
	ondragover={handleDragOver}
	ondrop={handleDrop}
/>

<h1 class="sr-only">Rig</h1>

<div class="@container">
	<!-- `dark` puts everything in the window, menus included, on the dark side of the theme -->
	<section
		aria-label="Rig"
		data-tour="rig-board"
		class="dark relative flex min-h-[calc(100dvh-4rem)] flex-col bg-fab-module text-fab-text scheme-dark md:min-h-dvh @5xl:h-dvh @5xl:min-h-[42rem]"
	>
		{#if backHref}
			<a
				href={backHref}
				class="focus-inset flex min-h-9 items-center gap-1 border-b border-black/70 bg-fab-high px-3 text-xs font-medium text-fab-soft hover:text-fab-text pointer-coarse:min-h-11"
			>
				<svg
					width="14"
					height="14"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.4"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="m15 18-6-6 6-6" />
				</svg>
				Back to practice
			</a>
		{/if}

		{#if !rig.ready}
			<!-- Settings and devices load in the browser -->
		{:else if !rig.supported}
			<div class="m-auto max-w-lg p-6">
				<p class="font-display text-2xl">This browser can't take audio input</p>
				<p class="mt-2 text-sm text-fab-soft">
					The rig needs a browser that can listen to an audio interface. Chrome on a Mac or PC is
					the one it's been played through.
				</p>
			</div>
		{:else if !rig.canList}
			<!-- First time here: the one thing to do, and what it leads to -->
			<div class="m-auto max-w-2xl p-6">
				<p class="font-display text-3xl font-bold">Plug in and play</p>
				<p class="mt-2 max-w-prose text-sm text-fab-soft">
					Play your amp, or your guitar through a NAM amp model, into the same headphones as the
					track. Your browser asks before a site can hear an input. Say yes, then pick your
					interface. What you play is only ever heard on this computer.
				</p>
				<button
					type="button"
					class="focus-live mt-5 min-h-11 rounded-full bg-fab-yellow px-6 font-bold text-fab-void transition-[filter] duration-150 hover:brightness-110 disabled:opacity-60"
					disabled={rig.busy}
					onclick={() => rig.allowAccess()}
				>
					Choose an input
				</button>
				{#if rig.error}
					<p role="alert" class="mt-3 text-sm text-fab-orange">{rig.error}</p>
				{/if}
				<dl class="mt-7 grid gap-x-8 gap-y-4 border-t border-white/10 pt-5 text-sm sm:grid-cols-2">
					<div>
						<dt class="font-bold">Real amp</dt>
						<dd class="mt-1 text-fab-soft">
							Your head into its load box, and the load box's line out into the interface. The cab
							IR does the speaker's job.
						</dd>
					</div>
					<div>
						<dt class="font-bold">NAM</dt>
						<dd class="mt-1 text-fab-soft">
							Your guitar straight into the interface. The amp model does the amp's job, and the cab
							IR the speaker's.
						</dd>
					</div>
				</dl>
			</div>
		{:else}
			<RigHeader {owner} onremove={removePreset} />

			{#if rig.error || notes.length > 0}
				<div class="space-y-1.5 border-b border-black/60 bg-fab-chrome px-3.5 py-2 text-xs">
					{#if rig.error}
						<div class="flex items-baseline justify-between gap-4">
							<p role="alert" class="text-fab-text">
								<span class="mr-1 text-fab-red" aria-hidden="true">▲</span>
								{rig.error}
							</p>
							<button
								type="button"
								class="focus-live shrink-0 rounded-sm font-medium text-fab-soft hover:text-fab-text"
								onclick={() => (rig.error = null)}
							>
								Dismiss
							</button>
						</div>
					{/if}
					{#each notes as note (note)}
						<p class="text-fab-soft">
							<span class="mr-1 text-fab-orange" aria-hidden="true">●</span>
							{note}
						</p>
					{/each}
				</div>
			{/if}

			<div class="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
				<div class="flex min-h-0 flex-1 flex-col gap-2.5 @5xl:flex-row">
					<!-- On a phone the display comes first, then the cab under it -->
					<div class="flex h-88 min-w-0 gap-1.5 @5xl:order-last @5xl:h-auto @5xl:flex-1">
						<div class="min-w-0 flex-1"><RigScope /></div>
						<!-- What's going to the headphones, with its peak over it -->
						<div
							class="flex w-6.5 shrink-0 flex-col items-center gap-1.5"
							data-testid="rig-output-meter"
							title="What's going to your headphones, in dB below full"
							aria-hidden="true"
						>
							<span
								class="text-xs leading-none font-medium {rig.limiting
									? 'text-fab-red'
									: 'text-fab-soft'}"
							>
								<Digits value={formatMeter(rig.outDb, rig.monitoring)} />
							</span>
							<div class="min-h-0 w-2.5 flex-1">
								<RigLevelBar db={rig.outDb} live={rig.monitoring} />
							</div>
							<span class="{fabLabel} text-fab-muted">Out</span>
						</div>
					</div>
					<RigCab />
				</div>
				<RigModules />
			</div>
			<RigStatusBar />
		{/if}

		{#if dropping}
			<div
				class="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-fab-teal bg-fab-teal/6"
			>
				<p class="rounded-full bg-fab-high px-5 py-2.5 text-sm font-bold">
					Drop .nam models and .wav IRs to add them
				</p>
			</div>
		{/if}
	</section>
</div>

<div class="page-frame">
	<section
		id="rig-library"
		aria-labelledby="rig-library-heading"
		class="@container min-w-0 scroll-mt-4"
	>
		<h2 id="rig-library-heading" class={sectionHeading}>Library</h2>
		<p class="mt-1 max-w-prose text-sm text-surface-600 dark:text-surface-300">
			Cab IRs you upload are kept with your account, so they're on your other devices too. NAM
			models, amps and pedals alike, and anything from TONE3000, stay in this browser. Drop files
			anywhere on this page to add them.
		</p>
		<div class="mt-3 grid grid-cols-[minmax(0,1fr)] gap-6 @3xl:grid-cols-2 @3xl:items-start">
			<RigFileList kind="models" {dropping} onremove={(file) => removeFile('models', file)} />
			<RigFileList kind="irs" {dropping} onremove={(file) => removeFile('irs', file)} />
		</div>
	</section>
</div>

<ConfirmDialog bind:this={confirmDialog} />
