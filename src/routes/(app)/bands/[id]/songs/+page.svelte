<script lang="ts">
	import Digits from '#lib/components/ui/Digits.svelte';
	import { enhance } from '$app/forms';
	import { formatDuration } from '#lib/utils/duration.js';
	import Toast from '#lib/components/ui/Toast.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import SongSearch from '#lib/components/songs/SongSearch.svelte';
	import SongSort from '#lib/components/songs/SongSort.svelte';
	import SongDetailPanel from '#lib/components/songs/SongDetailPanel.svelte';
	import AudioCountChip from '#lib/components/songs/AudioCountChip.svelte';

	let { data } = $props();

	// UI state
	let searchQuery = $state('');
	let durationFilter = $state<'all' | 'under3' | '3to5' | 'over5'>('all');
	let searchExpanded = $state(false);
	let sortBy = $state<'title' | 'duration'>('title');
	let sortDir = $state<'asc' | 'desc'>('asc');
	let showSharePicker = $state(false);
	let showAddForm = $state(false);
	let shareSearchQuery = $state('');

	// Add form state
	let newTitle = $state('');
	let newDuration = $state('');
	let newNotes = $state('');

	// Detail panel state — derived from data so the panel stays live across
	// refreshAll() after saves/uploads/renames/deletes
	let selectedSongId = $state<string | null>(null);

	// Component refs
	let toast: Toast;
	let confirmDialog: ConfirmDialog;
	let removeForm: HTMLFormElement;
	let removeInput: HTMLInputElement;

	async function handleRemoveSong(song: { bandSongId: string; title: string }) {
		const confirmed = await confirmDialog.confirm(
			'Remove song',
			`Are you sure you want to remove "${song.title}" from the band library?`
		);
		if (confirmed) {
			removeInput.value = song.bandSongId;
			removeForm.requestSubmit();
		}
	}

	// Get band songs with flattened song data
	let bandSongs = $derived(
		(data.bandSongs ?? []).map((bs: any) => ({
			bandSongId: bs.id,
			songId: bs.songs?.id ?? bs.song_id,
			title: bs.songs?.title ?? '',
			durationSeconds: bs.songs?.duration_seconds ?? 0,
			notes: bs.songs?.notes ?? null,
			ownerId: bs.songs?.user_id ?? null,
			audio: [...(bs.songs?.song_audio ?? [])].sort((a: any, b: any) =>
				a.created_at.localeCompare(b.created_at)
			),
			files: [...(bs.songs?.song_files ?? [])].sort((a: any, b: any) =>
				a.created_at.localeCompare(b.created_at)
			),
			addedBy: bs.added_by
		}))
	);

	let selectedSong = $derived(bandSongs.find((s: any) => s.songId === selectedSongId) ?? null);

	// Filter and sort band songs
	let filteredSongs = $derived.by(() => {
		let result = bandSongs;

		// Search filter
		if (searchQuery) {
			const q = searchQuery.toLowerCase();
			result = result.filter((s: any) => s.title.toLowerCase().includes(q));
		}

		// Duration filter
		if (durationFilter !== 'all') {
			result = result.filter((s: any) => {
				switch (durationFilter) {
					case 'under3':
						return s.durationSeconds < 180;
					case '3to5':
						return s.durationSeconds >= 180 && s.durationSeconds <= 300;
					case 'over5':
						return s.durationSeconds > 300;
					default:
						return true;
				}
			});
		}

		// Sort
		result = [...result].sort((a: any, b: any) => {
			let cmp = 0;
			switch (sortBy) {
				case 'title':
					cmp = a.title.localeCompare(b.title);
					break;
				case 'duration':
					cmp = a.durationSeconds - b.durationSeconds;
					break;
			}
			return sortDir === 'asc' ? cmp : -cmp;
		});

		return result;
	});

	// Personal songs not already in band
	let bandSongIds = $derived(new Set(bandSongs.map((bs: any) => bs.songId)));
	let availablePersonalSongs = $derived.by(() => {
		let songs = (data.personalSongs ?? []).filter((s: any) => !bandSongIds.has(s.id));
		if (shareSearchQuery) {
			const q = shareSearchQuery.toLowerCase();
			songs = songs.filter((s: any) => s.title.toLowerCase().includes(q));
		}
		return songs;
	});

	let hasSongs = $derived(bandSongs.length > 0);
	let hasResults = $derived(filteredSongs.length > 0);

	function resetAddForm() {
		newTitle = '';
		newDuration = '';
		newNotes = '';
	}

	let search: SongSearch | undefined = $state();
	let searchToggle: HTMLButtonElement | undefined = $state();

	function clearSearch() {
		searchQuery = '';
		durationFilter = 'all';
		// The button that called this is about to disappear
		search?.focusInput();
	}

	const sortOptions: { label: string; value: typeof sortBy }[] = [
		{ label: 'Title', value: 'title' },
		{ label: 'Duration', value: 'duration' }
	];
</script>

<svelte:head>
	<title>Songs · {data.band.name}</title>
</svelte:head>

<div class="page-frame">
	<!-- Header -->
	<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
		<h2 class="font-display text-2xl text-surface-900 dark:text-surface-100">Songs</h2>
		<div class="flex flex-wrap items-center gap-2">
			{#if hasSongs}
				<button
					bind:this={searchToggle}
					onclick={() => (searchExpanded = !searchExpanded)}
					class="flex items-center justify-center rounded-lg p-2 text-surface-500 hover:bg-surface-200 aria-expanded:bg-surface-200 aria-expanded:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-700 dark:aria-expanded:bg-surface-700 dark:aria-expanded:text-surface-100 pointer-coarse:h-11 pointer-coarse:w-11"
					aria-label="Search songs"
					aria-expanded={searchExpanded}
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<circle cx="11" cy="11" r="8" />
						<path d="m21 21-4.3-4.3" />
					</svg>
				</button>
			{/if}
			<button
				onclick={() => {
					showSharePicker = !showSharePicker;
					showAddForm = false;
				}}
				class="flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors md:min-h-0
					{showSharePicker
					? 'bg-accent-100 text-accent-700 dark:bg-accent-900/30 dark:text-accent-400'
					: 'text-surface-600 hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-700'}"
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
					<polyline points="16 6 12 2 8 6" />
					<line x1="12" y1="2" x2="12" y2="15" />
				</svg>
				Share from library
			</button>
			<button
				onclick={() => {
					showAddForm = !showAddForm;
					showSharePicker = false;
				}}
				class="flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors md:min-h-0
					{showAddForm
					? 'bg-accent-100 text-accent-700 dark:bg-accent-900/30 dark:text-accent-400'
					: 'bg-accent-500 text-white hover:bg-accent-600'}"
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M12 5v14M5 12h14" />
				</svg>
				Add song
			</button>
		</div>
	</div>

	<!-- Share from Library panel -->
	{#if showSharePicker}
		<div
			class="mt-4 rounded-xl border border-accent-200 bg-accent-50/50 p-4 dark:border-accent-800/50 dark:bg-accent-900/10"
		>
			<div class="mb-3 flex items-center justify-between">
				<h3 class="text-sm font-semibold text-surface-700 dark:text-surface-300">
					Share from your library
				</h3>
				<button
					onclick={() => (showSharePicker = false)}
					class="rounded p-1 text-surface-400 hover:bg-surface-200 dark:hover:bg-surface-700"
					aria-label="Close"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M18 6 6 18M6 6l12 12" />
					</svg>
				</button>
			</div>

			{#if data.personalSongs && data.personalSongs.length > 0}
				<input
					type="text"
					bind:value={shareSearchQuery}
					placeholder="Filter your songs..."
					class="focus-live mb-3 w-full rounded-lg border border-surface-300 bg-surface-50 px-3 py-1.5 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
				/>

				{#if availablePersonalSongs.length > 0}
					<div class="max-h-60 space-y-1 overflow-y-auto">
						{#each availablePersonalSongs as song (song.id)}
							<form
								method="POST"
								action="?/shareSong"
								use:enhance={() => {
									return async ({ result, update }) => {
										if (result.type === 'success') {
											toast.show('Song shared to band', { variant: 'success' });
											await update();
										} else if (result.type === 'failure') {
											toast.show(String((result as any).data?.error ?? 'Failed to share'), {
												variant: 'error'
											});
										}
									};
								}}
							>
								<input type="hidden" name="song_id" value={song.id} />
								<div
									class="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-accent-100/50 dark:hover:bg-accent-900/20"
								>
									<div class="flex items-center gap-3">
										<span class="text-sm font-medium text-surface-900 dark:text-surface-100"
											>{song.title}</span
										>
										<span class="text-xs text-surface-500 dark:text-surface-300"
											><Digits value={formatDuration(song.duration_seconds)} /></span
										>
									</div>
									<button
										type="submit"
										class="rounded-lg px-3 py-1 text-xs font-medium text-accent-600 hover:bg-accent-200/50 dark:text-accent-400 dark:hover:bg-accent-800/30"
									>
										Share
									</button>
								</div>
							</form>
						{/each}
					</div>
				{:else}
					<p class="py-4 text-center text-sm text-surface-500 dark:text-surface-300">
						{shareSearchQuery
							? 'No matching songs found.'
							: 'All your songs are already shared to this band.'}
					</p>
				{/if}
			{:else}
				<p class="py-4 text-center text-sm text-surface-500 dark:text-surface-300">
					Your personal library is empty. Add songs first in your <a
						href="/songs"
						class="text-accent-600 underline hover:text-accent-700 dark:text-accent-400"
						>song library</a
					>.
				</p>
			{/if}
		</div>
	{/if}

	<!-- Add New Song form -->
	{#if showAddForm}
		<div
			class="mt-4 rounded-xl border border-surface-200 bg-surface-50 p-4 dark:border-surface-700 dark:bg-surface-800/50"
		>
			<div class="mb-3 flex items-center justify-between">
				<h3 class="text-sm font-semibold text-surface-700 dark:text-surface-300">Add New Song</h3>
				<button
					onclick={() => (showAddForm = false)}
					class="rounded p-1 text-surface-400 hover:bg-surface-200 dark:hover:bg-surface-700"
					aria-label="Close"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M18 6 6 18M6 6l12 12" />
					</svg>
				</button>
			</div>

			<form
				method="POST"
				action="?/addNew"
				class="space-y-3"
				use:enhance={() => {
					return async ({ result, update }) => {
						if (result.type === 'success') {
							toast.show('Song added to band', { variant: 'success' });
							resetAddForm();
							showAddForm = false;
							await update();
						} else {
							await update();
						}
					};
				}}
			>
				<div class="flex gap-3">
					<input
						type="text"
						name="title"
						bind:value={newTitle}
						placeholder="Song title"
						required
						class="focus-live flex-1 rounded-lg border border-surface-300 bg-surface-50 px-3 py-1.5 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
					/>
					<input
						type="text"
						name="duration"
						bind:value={newDuration}
						placeholder="3:45"
						required
						inputmode="numeric"
						pattern={String.raw`\d{1,3}:[0-5]\d`}
						class="focus-live w-20 rounded-lg border border-surface-300 bg-surface-50 px-3 py-1.5 text-center text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
					/>
				</div>
				<input
					type="text"
					name="notes"
					bind:value={newNotes}
					placeholder="Notes (optional)"
					class="focus-live w-full rounded-lg border border-surface-300 bg-surface-50 px-3 py-1.5 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
				/>
				<button
					type="submit"
					class="w-full rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
				>
					Add Song
				</button>
			</form>
		</div>
	{/if}

	<!-- Search (collapsible) -->
	{#if hasSongs}
		<SongSearch
			bind:this={search}
			bind:searchQuery
			bind:durationFilter
			bind:expanded={searchExpanded}
			onclose={() => searchToggle?.focus()}
		/>
	{/if}

	{#if hasSongs}
		<SongSort options={sortOptions} bind:sortBy bind:sortDir />
		{#if hasResults}
			<!-- Song list -->
			<div
				class="mt-4 overflow-hidden rounded-xl border border-surface-200 bg-surface-50 dark:border-surface-700 dark:bg-surface-800/50"
			>
				{#each filteredSongs as song (song.bandSongId)}
					<div class="flex items-center border-b border-surface-200 dark:border-surface-700">
						<button
							class="flex-1 px-4 py-3 text-left transition-colors hover:bg-surface-100 dark:hover:bg-surface-800/50"
							onclick={() => (selectedSongId = song.songId)}
						>
							<div class="flex items-center justify-between">
								<span class="flex min-w-0 items-center gap-2">
									<span
										class="truncate text-base font-medium text-surface-900 dark:text-surface-100"
										>{song.title}</span
									>
									<AudioCountChip count={song.audio.length} />
								</span>
								<span class="ml-4 shrink-0 text-sm text-surface-500 dark:text-surface-300"
									><Digits value={formatDuration(song.durationSeconds)} /></span
								>
							</div>
						</button>
						<button
							type="button"
							onclick={() => handleRemoveSong(song)}
							class="mr-2 rounded p-1.5 text-surface-400 hover:bg-danger-50 hover:text-danger-500 dark:hover:bg-danger-900/20 dark:hover:text-danger-400"
							aria-label="Remove {song.title} from band"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M18 6 6 18M6 6l12 12" />
							</svg>
						</button>
					</div>
				{/each}
			</div>
		{:else}
			<!-- No search results -->
			<div
				class="mt-8 rounded-xl border border-dashed border-surface-300 bg-surface-50/50 p-8 text-center dark:border-surface-700 dark:bg-surface-900/50"
			>
				<p class="font-display text-lg text-surface-700 dark:text-surface-300">No songs match</p>
				<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
					Try a different search or clear your filters.
				</p>
				<button
					onclick={clearSearch}
					class="mt-4 rounded-lg bg-surface-200 px-4 py-2 text-sm font-medium text-surface-700 hover:bg-surface-300 dark:bg-surface-700 dark:text-surface-300 dark:hover:bg-surface-600"
				>
					Clear search
				</button>
			</div>
		{/if}
	{:else}
		<!-- Empty state -->
		<div
			class="mt-8 rounded-xl border border-dashed border-surface-300 bg-surface-50/50 p-12 text-center dark:border-surface-700 dark:bg-surface-900/50"
		>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				width="48"
				height="48"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="mx-auto text-surface-300 dark:text-surface-600"
			>
				<path
					d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z"
				/>
			</svg>
			<p class="mt-4 font-display text-lg text-surface-700 dark:text-surface-300">
				No songs in this band's library yet
			</p>
			<p class="mt-2 text-sm text-surface-500 dark:text-surface-300">
				Share songs from your personal library or add new ones.
			</p>
			<div class="mt-6 flex justify-center gap-3">
				<button
					onclick={() => {
						showSharePicker = true;
						showAddForm = false;
					}}
					class="rounded-lg bg-surface-200 px-4 py-2 text-sm font-medium text-surface-700 hover:bg-surface-300 dark:bg-surface-700 dark:text-surface-300 dark:hover:bg-surface-600"
				>
					Share from library
				</button>
				<button
					onclick={() => {
						showAddForm = true;
						showSharePicker = false;
					}}
					class="rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-accent-600"
				>
					Add New Song
				</button>
			</div>
		</div>
	{/if}
</div>

<!-- Song detail flyout -->
{#if selectedSong}
	<SongDetailPanel
		song={{
			id: selectedSong.songId,
			title: selectedSong.title,
			duration_seconds: selectedSong.durationSeconds,
			notes: selectedSong.notes
		}}
		variants={selectedSong.audio}
		files={selectedSong.files}
		supabase={data.supabase}
		canManage={selectedSong.ownerId === data.user?.id}
		userId={data.user?.id}
		practiceHref="/songs/{selectedSong.songId}/practice?from=/bands/{data.band.id}/songs"
		onclose={() => (selectedSongId = null)}
	/>
{/if}

<!-- Confirm dialog -->
<ConfirmDialog bind:this={confirmDialog} />

<!-- Hidden remove form (submitted after ConfirmDialog confirmation) -->
<form
	bind:this={removeForm}
	method="POST"
	action="?/removeSong"
	class="hidden"
	use:enhance={() => {
		return async ({ result, update }) => {
			if (result.type === 'success') {
				toast.show('Song removed from band', { variant: 'success' });
				await update();
			}
		};
	}}
>
	<input bind:this={removeInput} type="hidden" name="band_song_id" value="" />
</form>

<!-- Toast -->
<Toast bind:this={toast} />
