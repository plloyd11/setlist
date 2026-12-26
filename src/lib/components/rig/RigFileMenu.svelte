<script lang="ts">
	import Tone3000Browse from '#lib/components/practice/Tone3000Browse.svelte';
	import type { IrSlot } from '#lib/utils/rig.svelte.js';
	import type { RigFile } from '#lib/utils/rigStore.js';
	import { licenseLabel, type T3kKind } from '#lib/utils/tone3000.js';
	import { tone3000 } from '#lib/utils/tone3000Browser.svelte.js';
	import RigPopover from './RigPopover.svelte';

	/**
	 * Choosing a file for one of the rig's slots: an amp model, a pedal or a cab IR. The
	 * menu lists what's kept, and ends with the ways to get more: a file, or TONE3000,
	 * whose pick comes back into this same menu.
	 */
	let {
		label,
		noneLabel,
		kind,
		irSlot = 0,
		files,
		selected,
		loading = false,
		tint = 'var(--color-fab-teal)',
		onselect,
		onadd
	}: {
		/** Names the slot, e.g. "Cab IR"; the file input is "<label> file" */
		label: string;
		noneLabel: string;
		kind: T3kKind;
		/** For IRs: the first or the second */
		irSlot?: IrSlot;
		files: RigFile[];
		selected: string | null;
		loading?: boolean;
		tint?: string;
		onselect: (id: string | null) => void;
		onadd: (file: File) => void;
	} = $props();

	const uid = $props.id();
	const extension = $derived(kind === 'ir' ? '.wav' : '.nam');

	let menu: RigPopover | undefined = $state();
	let fileInput: HTMLInputElement | undefined = $state();

	let file = $derived(files.find((item) => item.id === selected));
	let mine = $derived(tone3000.kind === kind && tone3000.slot === irSlot);

	// A pick is made in TONE3000's own window. When it comes back, so does the menu.
	$effect(() => {
		if (mine && (tone3000.status === 'ready' || tone3000.error)) menu?.show();
	});

	function choose(id: string | null) {
		onselect(id);
		menu?.hide();
	}

	const row =
		'focus-inset flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors duration-100 hover:bg-white/8';
</script>

{#snippet option(id: string | null, text: string)}
	<li>
		<button type="button" class={row} aria-pressed={selected === id} onclick={() => choose(id)}>
			<svg
				class="h-3.5 w-3.5 shrink-0 {selected === id ? '' : 'invisible'}"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="3"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="m5 12 5 5L20 7" />
			</svg>
			<span class="min-w-0 flex-1 truncate" title={text}>{text}</span>
		</button>
	</li>
{/snippet}

<button
	type="button"
	popovertarget="{uid}-menu"
	aria-label="{label}: {file?.name ?? noneLabel}"
	title={file?.name}
	class="focus-live flex h-7.5 w-full min-w-0 items-center gap-2 rounded-full border border-white/10 bg-white/6 px-3 text-xs font-medium transition-colors duration-150 hover:bg-white/10"
>
	<span
		class="h-1.5 w-1.5 shrink-0 rounded-full bg-white/20"
		style:background-color={file ? tint : undefined}
		aria-hidden="true"
	></span>
	<span class="min-w-0 flex-1 truncate text-left {file ? 'text-fab-text' : 'text-fab-soft'}">
		{loading ? 'Loading…' : (file?.name ?? noneLabel)}
	</span>
	<svg
		class="h-3 w-3 shrink-0 text-fab-muted"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="3"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<path d="m6 9 6 6 6-6" />
	</svg>
</button>

<RigPopover
	bind:this={menu}
	id="{uid}-menu"
	{label}
	onclose={() => {
		// Put away with a tone in it: the tone is done with. One still being picked isn't.
		if (mine && tone3000.status !== 'choosing' && tone3000.status !== 'loading') tone3000.close();
	}}
>
	<ul class="-mx-1" aria-label="{label} choices">
		{@render option(null, noneLabel)}
		{#each files as item (item.id)}
			{@render option(item.id, item.name)}
		{/each}
	</ul>

	{#if file?.source && !mine}
		<!-- Where a TONE3000 file came from stays with it, as their terms ask -->
		<p class="mt-2 px-1 text-xs text-fab-soft">
			By {file.source.creator} · {licenseLabel(file.source.license)} ·
			<a
				href={file.source.toneUrl}
				target="_blank"
				rel="noopener noreferrer"
				title={file.source.toneTitle}
				class="focus-live rounded-sm font-medium text-fab-text underline underline-offset-2"
				>On TONE3000</a
			>
		</p>
	{/if}

	<div class="mt-2 border-t border-white/10 pt-2">
		<button
			type="button"
			class="focus-live min-h-11 w-full rounded-lg border border-surface-600 px-4 text-sm font-medium text-surface-200 transition-colors duration-150 hover:bg-white/8"
			onclick={() => fileInput?.click()}
		>
			Add a {extension} file
		</button>
		<input
			bind:this={fileInput}
			type="file"
			accept={kind === 'ir' ? '.wav,audio/wav,audio/x-wav' : '.nam'}
			aria-label="{label} file"
			class="hidden"
			onchange={(e) => {
				const picked = e.currentTarget.files?.[0];
				e.currentTarget.value = '';
				if (!picked) return;
				onadd(picked);
				menu?.hide();
			}}
		/>
		<Tone3000Browse {kind} {irSlot} />
	</div>
</RigPopover>
