<script lang="ts">
	import ShedScreen from '#lib/components/practice/ShedScreen.svelte';
	import SongStatus from '#lib/components/practice/SongStatus.svelte';
	import RunTimer from '#lib/components/practice/RunTimer.svelte';
	import type { TabSyncMap, TabSyncPoint } from '#lib/types/database.js';

	let { data } = $props();

	// Updated locally when a timed run is applied: reloading would re-sign the audio
	// and stop the player. Belongs to one song: the next one starts from its own.
	let applied = $state<{ songId: string; seconds: number } | null>(null);
	let lengthSeconds = $derived(
		applied && applied.songId === data.song.id ? applied.seconds : data.song.duration_seconds
	);

	// Maps saved here, laid over what the page loaded, so a tab opened again (after a PDF,
	// say) starts from the latest map and not the one from when the page came in. Belongs
	// to one song, like `applied`.
	let savedMaps = $state<{ songId: string; maps: TabSyncMap[] } | null>(null);
	let tabSyncMaps = $derived(
		savedMaps && savedMaps.songId === data.song.id ? savedMaps.maps : data.tabSyncMaps
	);

	/** Lining a tab up with a mix is saved for everyone who can see the song */
	async function saveTabSync(fileId: string, audioId: string, points: TabSyncPoint[]) {
		const songId = data.song.id;
		const body = new FormData();
		body.set('song_file_id', fileId);
		body.set('song_audio_id', audioId);
		body.set('points', JSON.stringify(points));
		try {
			const response = await fetch('?/saveTabSync', { method: 'POST', body });
			if (!response.ok) return false;
		} catch {
			return false;
		}
		if (songId !== data.song.id) return true;
		const others = tabSyncMaps.filter(
			(map) => !(map.song_file_id === fileId && map.song_audio_id === audioId)
		);
		savedMaps = {
			songId,
			maps:
				points.length > 0
					? [
							...others,
							{
								song_file_id: fileId,
								song_audio_id: audioId,
								song_id: songId,
								points,
								updated_by: data.user?.id ?? null,
								updated_at: new Date().toISOString()
							}
						]
					: others
		};
		return true;
	}
</script>

<svelte:head>
	<title>Shed: {data.song.title}</title>
</svelte:head>

{#snippet noAudio()}
	<div
		class="rounded-xl border border-dashed border-surface-300 bg-surface-50/50 p-6 text-center dark:border-surface-700 dark:bg-surface-900/50"
	>
		<p class="font-display text-lg text-surface-700 dark:text-surface-300">
			No rehearsal audio yet
		</p>
		<p class="mt-1 text-sm text-surface-500 dark:text-surface-300">
			Upload a mix from the song panel to play along, or shed it to the metronome.
		</p>
	</div>
{/snippet}

<!-- Going straight to the next song is a new screen: its own clock, plan step and player -->
{#key data.song.id}
	<ShedScreen
		item={{ kind: 'song', refId: data.song.id, label: data.song.title }}
		title={data.song.title}
		{lengthSeconds}
		variants={data.variants}
		charts={data.charts}
		notes={data.song.notes}
		backHref={data.backHref}
		emptyAudio={noAudio}
		sideLabel="Progress"
		tabSync={{ maps: tabSyncMaps, save: saveTabSync }}
	>
		{#snippet side(tracker)}
			<div class="flex flex-col gap-4">
				<SongStatus status={data.practice?.status ?? null} note={data.practice?.note ?? null} />
				<RunTimer
					{lengthSeconds}
					isShared={data.isShared}
					onrun={(seconds) => tracker?.setRun(seconds, 'stopwatch')}
					onapplied={(seconds, previous) => {
						applied = { songId: data.song.id, seconds };
						tracker?.setLengthApplied(previous);
					}}
				/>
			</div>
		{/snippet}
	</ShedScreen>
{/key}
