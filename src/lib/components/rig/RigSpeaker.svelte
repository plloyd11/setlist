<script lang="ts">
	import { irShares, rig } from '#lib/utils/rig.svelte.js';
	import { fabLabel } from './fab.js';

	/**
	 * The cab: a speaker that moves with the sound, with a numbered mark on the cone for
	 * each IR. The more of the mix an IR has, the brighter its mark.
	 */
	const uid = $props.id();
	const reduceMotion =
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const TURNS = [45, 135, 225, 315];
	const RIDGES = Array.from({ length: 13 }, (_, i) => 76 * (0.3 + (0.7 * (i + 1)) / 14));

	let first = $derived(rig.irs.some((file) => file.id === rig.setup.irId));
	let second = $derived(rig.irs.some((file) => file.id === rig.setup.irId2));
	let shares = $derived(irShares(rig.setup.irBlend, first, second));
	// The first mic at the edge of the cap, the second out on the cone
	let marks = $derived(
		[
			{ number: 1, x: -26, y: 20, on: first, share: shares[0] },
			{ number: 2, x: 44, y: 30, on: second, share: shares[1] }
		].filter((mark) => mark.on)
	);
	let push = $derived(reduceMotion ? 0 : rig.thump);
	let summary = $derived(
		first && second
			? `Cab: two IRs, ${Math.round(shares[0] * 100)} to ${Math.round(shares[1] * 100)}`
			: first || second
				? 'Cab: one IR'
				: 'Cab: no IR'
	);
</script>

<div
	class="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-black/70 bg-linear-to-b from-[#1d1e24] to-[#0e0f13]"
>
	<svg
		viewBox="-104 -104 208 212"
		role="img"
		aria-label={summary}
		class="absolute inset-0 h-full w-full p-2"
	>
		<defs>
			<linearGradient id="{uid}-frame" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#3a3c45" />
				<stop offset="1" stop-color="#17181d" />
			</linearGradient>
			<radialGradient id="{uid}-roll">
				<stop offset="0.7" stop-color="#0d0d10" />
				<stop offset="0.79" stop-color="#0d0d10" />
				<stop offset="0.9" stop-color="#34363d" />
				<stop offset="1" stop-color="#101014" />
			</radialGradient>
			<radialGradient id="{uid}-cone">
				<stop offset="0.13" stop-color="#09090b" />
				<stop offset="0.56" stop-color="#1a1b20" />
				<stop offset="1" stop-color="#2a2c33" />
			</radialGradient>
			<radialGradient id="{uid}-cap" cx="0.35" cy="0.3" r="0.75">
				<stop offset="0" stop-color="#3b3d46" />
				<stop offset="0.5" stop-color="#1c1d22" />
				<stop offset="1" stop-color="#0e0e11" />
			</radialGradient>
			<radialGradient id="{uid}-halo">
				<stop offset="0.3" stop-color="var(--color-fab-teal)" stop-opacity="0.35" />
				<stop offset="1" stop-color="var(--color-fab-teal)" stop-opacity="0" />
			</radialGradient>
		</defs>

		<!-- The frame, bolted to the baffle -->
		<circle cy="3" r="100" fill="#000" fill-opacity="0.6" />
		<circle r="100" fill="url(#{uid}-frame)" stroke="#000" stroke-opacity="0.8" />
		{#each TURNS as turn (turn)}
			<circle
				cx="95.5"
				r="2.2"
				fill="#08080a"
				stroke="#fff"
				stroke-opacity="0.18"
				stroke-width="0.7"
				transform="rotate({turn})"
			/>
		{/each}

		<!-- The gasket, then the rolled edge that lets the cone move -->
		<circle r="91" fill="#0a0a0d" />
		<circle r="87" fill="url(#{uid}-roll)" />

		<g transform="scale({1 + 0.012 * push})">
			<circle r="76" fill="url(#{uid}-cone)" stroke="#000" stroke-opacity="0.7" />
			<g fill="none">
				{#each RIDGES as r (r)}
					<circle {r} stroke="#000" stroke-opacity="0.34" stroke-width="1.2" />
					<circle r={r + 1} stroke="#fff" stroke-opacity="0.045" stroke-width="0.8" />
				{/each}
			</g>
		</g>
		<g transform="scale({1 + 0.02 * push})">
			<circle cy="1.2" r="25" fill="#000" fill-opacity="0.5" />
			<circle r="25" fill="url(#{uid}-cap)" stroke="#000" stroke-opacity="0.75" />
		</g>

		{#each marks as mark (mark.number)}
			<g transform="translate({mark.x} {mark.y})">
				<circle r={12 + 10 * mark.share} fill="url(#{uid}-halo)" opacity={mark.share} />
				<circle
					r="7.5"
					fill="var(--color-fab-void)"
					stroke="var(--color-fab-teal)"
					stroke-width="1.3"
					stroke-opacity={0.35 + 0.65 * mark.share}
				/>
				<text
					y="2.9"
					text-anchor="middle"
					font-size="8"
					font-weight="700"
					fill="var(--color-fab-teal)"
					fill-opacity={0.5 + 0.5 * mark.share}
				>
					{mark.number}
				</text>
			</g>
		{/each}
	</svg>
	{#if marks.length === 0}
		<p class="{fabLabel} absolute inset-x-0 bottom-[22%] text-center text-fab-soft">No cab IR</p>
	{/if}
</div>
