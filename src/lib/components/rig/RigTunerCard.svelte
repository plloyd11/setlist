<script lang="ts">
	import { rig } from '#lib/utils/rig.svelte.js';
	import TunerReadout from './TunerReadout.svelte';
</script>

<!-- The tuner, over the top of the display while it's on -->
<div
	class="absolute top-14 left-1/2 w-80 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl border border-white/10 bg-fab-high/97 px-5 py-4 shadow-[0_6px_28px_rgba(0,0,0,0.55)]"
>
	<TunerReadout />
	<p class="mt-2 text-center text-xs text-fab-soft">
		{rig.settings.mode === 'nam'
			? 'Your headphones are muted while you tune.'
			: 'Your headphones are muted. Tune on the clean channel: drive blurs the note.'}
	</p>
</div>
