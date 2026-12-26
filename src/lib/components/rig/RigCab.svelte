<script lang="ts">
	import type { Snippet } from 'svelte';
	import { rig, type IrSlot } from '#lib/utils/rig.svelte.js';
	import { licenseLabel } from '#lib/utils/tone3000.js';
	import { fabLabel } from './fab.js';
	import RigFileMenu from './RigFileMenu.svelte';
	import RigMix from './RigMix.svelte';
	import RigSpeaker from './RigSpeaker.svelte';

	/** The cab: the speaker, and under it the IRs that are its sound and the mix between them */
	let ir = $derived(rig.irs.find((file) => file.id === rig.setup.irId));
	let ir2 = $derived(rig.irs.find((file) => file.id === rig.setup.irId2));

	const SLOTS = [
		{ label: 'Cab IR', none: 'No IR', hint: 'The speaker and the mic in front of it' },
		{ label: 'Second IR', none: 'No second IR', hint: 'A second mic, or a second cab' }
	];
</script>

<!-- A box with its name set into the top edge -->
{#snippet box(title: string, content: Snippet)}
	<fieldset class="min-w-0 rounded-[10px] border border-fab-line px-3 pt-0.5 pb-2.5">
		<legend class="{fabLabel} mx-auto px-1.5 text-fab-muted">{title}</legend>
		{@render content()}
	</fieldset>
{/snippet}

{#snippet slot(at: IrSlot)}
	{@const file = at === 0 ? ir : ir2}
	<RigFileMenu
		label={SLOTS[at].label}
		noneLabel={SLOTS[at].none}
		kind="ir"
		irSlot={at}
		files={rig.irs}
		selected={file?.id ?? null}
		onselect={(id) => rig.selectIr(id, at)}
		onadd={(added) => rig.addIr(added, at)}
	/>
	<p class="mt-1.5 truncate px-3 text-xs text-fab-muted">
		{file?.source
			? `By ${file.source.creator} · ${licenseLabel(file.source.license)} · TONE3000`
			: SLOTS[at].hint}
	</p>
{/snippet}
{#snippet first()}{@render slot(0)}{/snippet}
{#snippet mix()}<RigMix enabled={!!ir && !!ir2} />{/snippet}
{#snippet second()}{@render slot(1)}{/snippet}

<div
	role="group"
	aria-label="Cab"
	class="grid min-w-0 gap-2.5 @lg:grid-cols-[11rem_minmax(0,1fr)] @5xl:flex @5xl:w-66 @5xl:shrink-0 @5xl:flex-col"
>
	<div class="hidden min-h-0 @lg:flex @5xl:flex-1">
		<RigSpeaker />
	</div>
	<div class="flex min-w-0 flex-col gap-1.5">
		{@render box('IR 1', first)}
		{@render box('Mix', mix)}
		{@render box('IR 2', second)}
	</div>
</div>
