<script lang="ts">
	import { untrack } from 'svelte';
	import { dndzone, SHADOW_ITEM_MARKER_PROPERTY_NAME, TRIGGERS } from 'svelte-dnd-action';
	import { refreshAll } from '$app/navigation';
	import { deserialize } from '$app/forms';
	import SetlistSongRow from '#lib/components/setlists/SetlistSongRow.svelte';
	import SetlistGapRow from '#lib/components/setlists/SetlistGapRow.svelte';
	import LibrarySongRow from '#lib/components/setlists/LibrarySongRow.svelte';
	import SetlistHeader, { type SetlistGig } from '#lib/components/setlists/SetlistHeader.svelte';
	import MoveToBandDialog from '#lib/components/setlists/MoveToBandDialog.svelte';
	import TimingBar from '#lib/components/setlists/TimingBar.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import type { Profile, Setlist, Song } from '#lib/types/database.js';

	// Shared by the personal and band setlist pages. RLS authorizes both, and the
	// form actions are relative, so each page's own +page.server.ts handles them.
	let {
		data,
		band = false
	}: {
		data: {
			setlist: Setlist;
			setlistSongs: any[];
			songs: Song[];
			profile?: Profile | null;
			gig?: SetlistGig | null;
			/** The bands a personal set can be moved to */
			bands?: { id: string; name: string }[];
		};
		band?: boolean;
	} = $props();

	const flipDurationMs = 200;

	let moveDialog = $state<MoveToBandDialog>();

	// Mobile tab state
	let activeTab = $state<'library' | 'setlist'>('setlist');

	// Search state
	let searchQuery = $state('');

	// Drag-in-flight: lights the setlist drop zone (Limelight = live)
	let dragActive = $state(false);

	// Toast
	let toast: Toast;

	// DnD item types
	type LibraryItem = Song & { id: string };
	type SetlistItem = {
		id: string;
		song_id: string | null; // null = gap row
		title: string;
		duration_seconds: number; // for gaps this mirrors gap_seconds so totals just work
		gap_seconds: number | null;
		gap_label: string | null;
		notes: string | null;
		position: number;
		isNew?: boolean;
		[SHADOW_ITEM_MARKER_PROPERTY_NAME]?: boolean;
	};

	// Map a server setlist_songs row (song or gap) to a SetlistItem
	function toSetlistItem(ss: any): SetlistItem {
		return {
			id: ss.id,
			song_id: ss.song_id,
			title: ss.songs?.title ?? '',
			duration_seconds: ss.song_id ? (ss.songs?.duration_seconds ?? 0) : (ss.gap_seconds ?? 0),
			gap_seconds: ss.gap_seconds ?? null,
			gap_label: ss.gap_label ?? null,
			notes: ss.songs?.notes ?? null,
			position: ss.position
		};
	}

	// Mutations run one at a time, in the order they were made. Without this a save
	// can reach the server before an add it knows nothing about has come back, and
	// save_setlist_order deletes rows missing from its payload. Optimistic changes
	// still apply immediately; only the server calls wait their turn.
	let pendingMutations = 0;
	let resyncNeeded = false;
	let queueTail: Promise<void> = Promise.resolve();

	function enqueue(task: () => Promise<void>): Promise<void> {
		pendingMutations += 1;
		queueTail = queueTail
			.then(task)
			.catch(() => {
				resyncNeeded = true;
			})
			.finally(() => {
				pendingMutations -= 1;
				if (pendingMutations === 0 && resyncNeeded) {
					resyncNeeded = false;
					void refreshAll();
				}
			});
		return queueTail;
	}

	// Form actions answer in devalue's format, not plain JSON
	function actionData(text: string): Record<string, any> | null {
		try {
			const result = deserialize(text);
			return result.type === 'success' ? (result.data ?? null) : null;
		} catch {
			return null;
		}
	}

	// State for DnD zones — initialized inline so SSR renders the setlist
	// immediately; the $effect blocks below resync after refreshAll.
	// svelte-ignore state_referenced_locally
	let libraryItems = $state<LibraryItem[]>(data.songs.map((s: Song) => ({ ...s, id: s.id })));
	let setlistItems = $state<SetlistItem[]>(
		// svelte-ignore state_referenced_locally
		data.setlistSongs.map(toSetlistItem)
	);

	// Filtered library items (search)
	let filteredLibraryItems = $derived.by(() => {
		if (!searchQuery) return libraryItems;
		const q = searchQuery.toLowerCase();
		return libraryItems.filter((s) => s.title.toLowerCase().includes(q));
	});

	// Keep a set of song IDs already in the setlist (for visual indicator)
	let songsInSetlist = $derived(new Set(setlistItems.map((s) => s.song_id)));

	// Sync library items when data changes (e.g. after refreshAll)
	$effect(() => {
		libraryItems = data.songs.map((s: Song) => ({ ...s, id: s.id }));
	});

	$effect(() => {
		// Track only data.setlistSongs. Server data must not overwrite optimistic
		// state while mutations are queued or a drag holds a placeholder in the list.
		const serverItems = data.setlistSongs;
		if (pendingMutations > 0 || untrack(() => dragActive)) return;
		setlistItems = serverItems.map(toSetlistItem);
	});

	// Library zone handlers (copy-on-drag: songs stay in library)
	// A keyboard drop ends with this consider event and no finalize, so it has to
	// end the drag here too: queued saves wait for dragActive to clear
	function handleLibraryConsider(
		e: CustomEvent<{ items: LibraryItem[]; info: { trigger: string } }>
	) {
		dragActive = e.detail.info.trigger !== TRIGGERS.DRAG_STOPPED;
		libraryItems = e.detail.items;
	}

	function handleLibraryFinalize(e: CustomEvent<{ items: LibraryItem[] }>) {
		// Reset library to original (copy-on-drag pattern)
		libraryItems = data.songs.map((s: Song) => ({ ...s, id: s.id }));
		dragActive = false;
	}

	// Setlist zone handlers
	function handleSetlistConsider(
		e: CustomEvent<{ items: SetlistItem[]; info: { trigger: string } }>
	) {
		dragActive = e.detail.info.trigger !== TRIGGERS.DRAG_STOPPED;
		setlistItems = e.detail.items;
	}

	function handleSetlistFinalize(e: CustomEvent<{ items: SetlistItem[] }>) {
		dragActive = false;
		const items = e.detail.items;

		// Detect new items from library: library items have no song_id field (they ARE
		// the song). Setlist items always have song_id set — except gaps, which carry
		// gap_seconds instead.
		const processed = items.map((item, index) => {
			const isNewFromLibrary =
				!item.song_id && item.gap_seconds == null && !item[SHADOW_ITEM_MARKER_PROPERTY_NAME];
			if (isNewFromLibrary) {
				// This is a new song from the library - assign new setlist_songs id
				const songData = data.songs.find((s: Song) => s.id === item.id);
				return {
					id: crypto.randomUUID(),
					song_id: item.id,
					title: songData?.title ?? item.title ?? 'Unknown',
					duration_seconds: songData?.duration_seconds ?? item.duration_seconds ?? 0,
					gap_seconds: null,
					gap_label: null,
					notes: songData?.notes ?? null,
					position: index,
					isNew: true
				};
			}
			return { ...item, position: index };
		});

		setlistItems = processed;
		persistOrder();
	}

	// Row ids the server assigned to items that were new when sent, so a removal
	// queued before its row's id came back still targets the right row
	const savedRowIds = new Map<string, string>();
	let saveQueued = false;

	// Persist order to DB
	function persistOrder() {
		// The queued save reads the latest order when it runs, so one is enough
		if (saveQueued) return;
		saveQueued = true;
		enqueue(async () => {
			saveQueued = false;
			// Mid-drag the list holds a placeholder; that drag's finalize queues a save
			if (dragActive) return;

			const sent = setlistItems;
			const formData = new FormData();
			formData.set(
				'items',
				JSON.stringify(
					sent.map((item, index) => ({
						id: item.isNew ? undefined : item.id,
						song_id: item.song_id,
						gap_seconds: item.gap_seconds,
						gap_label: item.gap_label,
						position: index
					}))
				)
			);

			try {
				const response = await fetch('?/saveOrder', {
					method: 'POST',
					body: formData
				});
				if (!response.ok) {
					toast?.show('Failed to save order', { variant: 'error' });
					resyncNeeded = true;
					return;
				}
				const saved = actionData(await response.text())?.items;
				if (Array.isArray(saved)) {
					adoptSavedIds(sent, saved);
				} else {
					resyncNeeded = true;
				}
			} catch {
				toast?.show('Failed to save order', { variant: 'error' });
				resyncNeeded = true;
			}
		});
	}

	// Swap temporary ids for real ones and leave everything else alone: the user may
	// have reordered or edited rows since this save was sent.
	function adoptSavedIds(sent: SetlistItem[], saved: any[]) {
		const savedByPosition = new Map(saved.map((row) => [row.position, row]));
		const realIds = new Map<string, string>();
		sent.forEach((item, position) => {
			const row = savedByPosition.get(position);
			if (item.isNew && row?.song_id === item.song_id) {
				realIds.set(item.id, row.id);
				savedRowIds.set(item.id, row.id);
			}
		});
		// Rekeying a row mid-drag would drop the grab. Left alone, the row stays isNew
		// and the drag's save replaces it: save_setlist_order prunes the earlier insert.
		if (realIds.size === 0 || dragActive) return;
		setlistItems = setlistItems.map((item) => {
			const id = realIds.get(item.id);
			return id ? { ...item, id, isNew: false } : item;
		});
	}

	// Add song via tap (mobile)
	function handleAddSong(song: Song) {
		return enqueue(async () => {
			const formData = new FormData();
			formData.set('song_id', song.id);

			try {
				const response = await fetch('?/addSong', {
					method: 'POST',
					body: formData
				});
				if (!response.ok) {
					toast?.show('Failed to add song', { variant: 'error' });
					return;
				}
				const ss = actionData(await response.text())?.setlistSong;
				if (ss) {
					setlistItems = [
						...setlistItems,
						{
							id: ss.id,
							song_id: ss.song_id ?? song.id,
							title: ss.songs?.title ?? song.title,
							duration_seconds: ss.songs?.duration_seconds ?? song.duration_seconds,
							gap_seconds: null,
							gap_label: null,
							notes: ss.songs?.notes ?? song.notes ?? null,
							position: ss.position ?? setlistItems.length
						}
					];
				} else {
					resyncNeeded = true;
				}
				toast?.show(`Added "${song.title}"`, { variant: 'success' });
			} catch {
				toast?.show('Failed to add song', { variant: 'error' });
				// The insert may have committed even though the response was lost
				resyncNeeded = true;
			}
		});
	}

	// Remove song from setlist
	function handleRemoveSong(setlistSongId: string) {
		// Optimistic removal
		setlistItems = setlistItems.filter((s) => s.id !== setlistSongId);

		return enqueue(async () => {
			const formData = new FormData();
			formData.set('setlist_song_id', savedRowIds.get(setlistSongId) ?? setlistSongId);

			try {
				const response = await fetch('?/removeSong', {
					method: 'POST',
					body: formData
				});
				// e.g. 404 when the row is already gone: resync from the server
				if (!response.ok) resyncNeeded = true;
			} catch {
				toast?.show('Failed to remove song', { variant: 'error' });
				resyncNeeded = true;
			}
		});
	}

	// Add a 30s gap block at the end of the setlist
	function handleAddGap() {
		return enqueue(async () => {
			const formData = new FormData();
			formData.set('gap_seconds', '30');

			try {
				const response = await fetch('?/addGap', {
					method: 'POST',
					body: formData
				});
				if (!response.ok) {
					toast?.show('Failed to add gap', { variant: 'error' });
					return;
				}
				const ss = actionData(await response.text())?.setlistSong;
				if (ss) {
					setlistItems = [
						...setlistItems,
						{
							id: ss.id,
							song_id: null,
							title: '',
							duration_seconds: ss.gap_seconds ?? 30,
							gap_seconds: ss.gap_seconds ?? 30,
							gap_label: ss.gap_label ?? null,
							notes: null,
							position: ss.position ?? setlistItems.length
						}
					];
				} else {
					resyncNeeded = true;
				}
			} catch {
				toast?.show('Failed to add gap', { variant: 'error' });
				resyncNeeded = true;
			}
		});
	}

	// Change a gap's duration (optimistic, synced via updateGap action)
	function handleGapDurationChange(id: string, seconds: number) {
		setlistItems = setlistItems.map((item) =>
			item.id === id ? { ...item, gap_seconds: seconds, duration_seconds: seconds } : item
		);

		const formData = new FormData();
		formData.set('setlist_song_id', id);
		formData.set('gap_seconds', String(seconds));
		return syncGapUpdate(formData);
	}

	// Rename a gap (optimistic; empty label clears the name)
	function handleGapLabelChange(id: string, label: string) {
		setlistItems = setlistItems.map((item) =>
			item.id === id ? { ...item, gap_label: label || null } : item
		);

		const formData = new FormData();
		formData.set('setlist_song_id', id);
		formData.set('gap_label', label);
		return syncGapUpdate(formData);
	}

	function syncGapUpdate(formData: FormData) {
		return enqueue(async () => {
			try {
				const response = await fetch('?/updateGap', {
					method: 'POST',
					body: formData
				});
				if (!response.ok) resyncNeeded = true;
			} catch {
				toast?.show('Failed to update gap', { variant: 'error' });
				resyncNeeded = true;
			}
		});
	}

	// Update target time
	async function handleTargetChange(seconds: number | null) {
		await handleUpdateSetlist({ target_seconds: seconds });
	}

	// Update transition time
	async function handleTransitionChange(seconds: number) {
		await handleUpdateSetlist({ transition_seconds: seconds });
	}

	// Update setlist metadata
	async function handleUpdateSetlist(updates: Record<string, unknown>) {
		const formData = new FormData();
		for (const [key, value] of Object.entries(updates)) {
			formData.set(key, value != null ? String(value) : '');
		}

		try {
			const response = await fetch('?/updateSetlist', {
				method: 'POST',
				body: formData
			});
			if (response.ok) {
				await refreshAll();
			} else {
				toast?.show('Failed to update setlist', { variant: 'error' });
			}
		} catch {
			toast?.show('Failed to update setlist', { variant: 'error' });
		}
	}

	// Share toggle state
	let shareLoading = $state(false);
	let copiedShareLink = $state(false);
	let isShared = $derived(!!data.setlist.share_token);
	let shareUrl = $derived.by(() => {
		if (!data.setlist.share_token) return '';
		const origin = typeof window !== 'undefined' ? window.location.origin : '';
		return `${origin}/share/${data.setlist.share_token}`;
	});

	async function toggleShare() {
		shareLoading = true;
		try {
			const formData = new FormData();
			if (isShared) {
				// Turn off sharing
				formData.set('share_token', '');
			} else {
				// Turn on sharing - generate UUID
				formData.set('share_token', crypto.randomUUID());
			}
			const response = await fetch('?/toggleShare', {
				method: 'POST',
				body: formData
			});
			if (response.ok) {
				await refreshAll();
			} else {
				toast?.show('Failed to update sharing', { variant: 'error' });
			}
		} catch {
			toast?.show('Failed to update sharing', { variant: 'error' });
		} finally {
			shareLoading = false;
		}
	}

	async function copyShareLink() {
		if (!shareUrl) return;
		try {
			await navigator.clipboard.writeText(shareUrl);
			copiedShareLink = true;
			setTimeout(() => (copiedShareLink = false), 2000);
		} catch {
			toast?.show('Failed to copy link', { variant: 'error' });
		}
	}
</script>

<div class="flex h-full flex-col">
	<!-- Mobile tab toggle (below md) -->
	<div class="flex border-b border-surface-200 md:hidden dark:border-surface-700">
		<button
			onclick={() => (activeTab = 'library')}
			class="flex-1 px-4 py-3 text-center text-sm font-medium transition-colors {activeTab ===
			'library'
				? 'border-b-2 border-accent-500 text-accent-700 dark:border-accent-400 dark:text-accent-300'
				: 'text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-100'}"
		>
			{band ? 'Band Library' : 'Library'}
		</button>
		<button
			onclick={() => (activeTab = 'setlist')}
			class="flex-1 px-4 py-3 text-center text-sm font-medium transition-colors {activeTab ===
			'setlist'
				? 'border-b-2 border-accent-500 text-accent-700 dark:border-accent-400 dark:text-accent-300'
				: 'text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-100'}"
		>
			Setlist
			{#if setlistItems.length > 0}
				<span
					class="ml-1 rounded-full bg-accent-100 px-1.5 text-xs text-accent-700 dark:bg-accent-900/40 dark:text-accent-300"
				>
					{setlistItems.length}
				</span>
			{/if}
		</button>
	</div>

	<!-- Two-panel layout. grid-rows-[minmax(0,1fr)] caps the row at the container
	     height so each panel scrolls internally — without it the row auto-sizes to
	     the song list and pushes the timing bar off-screen. -->
	<div class="flex min-h-0 flex-1 md:grid md:grid-cols-[320px_1fr] md:grid-rows-[minmax(0,1fr)]">
		<!-- Library panel -->
		<div
			class="min-w-0 flex-1 flex-col border-r border-surface-200 bg-surface-50 md:flex dark:border-surface-700 dark:bg-surface-900/50 {activeTab ===
			'library'
				? 'flex'
				: 'hidden'}"
		>
			<div class="p-3">
				<h2 class="font-display text-lg text-surface-900 dark:text-surface-100">
					{band ? 'Band Library' : 'Song Library'}
				</h2>
				<!-- Search -->
				<input
					type="text"
					bind:value={searchQuery}
					placeholder={band ? 'Search band songs...' : 'Search songs...'}
					aria-label={band ? 'Search band songs' : 'Search songs'}
					class="focus-live mt-2 w-full rounded-lg border border-surface-300 bg-surface-50 px-3 py-1.5 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
				/>
			</div>

			<!-- Library DnD zone (empty-state overlay lives outside the zone:
			     all direct children of a dndzone must correspond to items) -->
			<div class="relative flex min-h-0 flex-1 flex-col">
				<div
					class="flex-1 overflow-y-auto p-3 pt-0"
					use:dndzone={{
						items: filteredLibraryItems,
						flipDurationMs,
						type: 'setlist-songs',
						dropFromOthersDisabled: true
					}}
					onconsider={handleLibraryConsider}
					onfinalize={handleLibraryFinalize}
				>
					{#each filteredLibraryItems as song (song.id)}
						<div class="mb-1.5">
							<LibrarySongRow {song} inSet={songsInSetlist.has(song.id)} onTap={handleAddSong} />
						</div>
					{/each}
				</div>
				{#if filteredLibraryItems.length === 0}
					<p
						class="pointer-events-none absolute inset-x-0 top-0 py-8 text-center text-sm text-surface-500 dark:text-surface-300"
					>
						{#if searchQuery}
							No songs match your search
						{:else if band}
							No songs in band library
						{:else}
							No songs in your library
						{/if}
					</p>
				{/if}
			</div>
		</div>

		<!-- Setlist panel. min-w-0: a flex child otherwise grows to its widest unwrapped
		     text, and one long title or note pushes the whole builder off a phone. -->
		<div class="min-w-0 flex-1 flex-col md:flex {activeTab === 'setlist' ? 'flex' : 'hidden'}">
			<div class="flex-1 overflow-y-auto page-frame">
				<!-- Setlist header -->
				<SetlistHeader
					setlist={data.setlist}
					profile={data.profile ?? null}
					gig={data.gig ?? null}
					onUpdate={handleUpdateSetlist}
				/>

				<!-- Share toggle -->
				<div class="mb-4 flex flex-col items-center gap-2">
					<div class="flex flex-wrap items-center justify-center gap-2">
						<button
							onclick={toggleShare}
							disabled={shareLoading}
							class="flex min-h-11 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors md:min-h-0 {isShared
								? 'bg-accent-100 text-accent-800 shadow-glow-accent hover:bg-accent-200 dark:bg-accent-900/40 dark:text-accent-300 dark:hover:bg-accent-900/60'
								: 'bg-surface-100 text-surface-600 hover:bg-surface-200 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700'}"
						>
							{#if shareLoading}
								<svg class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
									<circle
										cx="12"
										cy="12"
										r="10"
										stroke="currentColor"
										stroke-width="4"
										class="opacity-25"
									/>
									<path
										fill="currentColor"
										d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
										class="opacity-75"
									/>
								</svg>
							{:else}
								<svg
									class="h-4 w-4"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									stroke-width="2"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
									/>
								</svg>
							{/if}
							{isShared ? 'Sharing on' : 'Share'}
						</button>

						<a
							href="/setlists/{data.setlist.id}/print"
							class="flex min-h-11 items-center gap-2 rounded-lg bg-surface-100 px-3 py-1.5 text-sm font-medium text-surface-600 transition-colors hover:bg-surface-200 md:min-h-0 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700"
						>
							<svg
								class="h-4 w-4"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="1.5"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Z"
								/>
							</svg>
							Print
						</a>

						<a
							href="/setlists/{data.setlist.id}/rehearse"
							class="flex min-h-11 items-center gap-2 rounded-lg bg-surface-100 px-3 py-1.5 text-sm font-medium text-surface-600 transition-colors hover:bg-surface-200 md:min-h-0 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700"
						>
							<svg class="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
								<path
									d="M8 5.14v13.72a1 1 0 001.5.86l11-6.86a1 1 0 000-1.72l-11-6.86a1 1 0 00-1.5.86z"
								/>
							</svg>
							Rehearse
						</a>

						{#if !band && !data.setlist.band_id && data.bands?.length}
							<button
								type="button"
								onclick={() => moveDialog?.open()}
								class="flex min-h-11 items-center gap-2 rounded-lg bg-surface-100 px-3 py-1.5 text-sm font-medium text-surface-600 transition-colors hover:bg-surface-200 md:min-h-0 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700"
							>
								<svg
									class="h-4 w-4"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									stroke-width="1.5"
									aria-hidden="true"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z"
									/>
								</svg>
								Move to band
							</button>
							<MoveToBandDialog bind:this={moveDialog} bands={data.bands} />
						{/if}
					</div>

					{#if isShared && shareUrl}
						<div
							class="flex items-center gap-2 rounded-lg bg-surface-100 px-3 py-1.5 dark:bg-surface-800"
						>
							<span
								class="max-w-[200px] truncate text-xs text-surface-500 md:max-w-sm dark:text-surface-300"
							>
								{shareUrl}
							</span>
							<button
								onclick={copyShareLink}
								class="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-accent-600 hover:bg-accent-100 dark:text-accent-400 dark:hover:bg-accent-900/30"
							>
								{copiedShareLink ? 'Copied!' : 'Copy'}
							</button>
						</div>
					{/if}
				</div>

				<!-- Setlist DnD zone (empty-state overlay lives outside the zone:
				     all direct children of a dndzone must correspond to items) -->
				<div class="relative">
					<div
						class="min-h-[120px] rounded-lg transition-shadow duration-150 motion-reduce:transition-none {dragActive
							? 'shadow-glow-neon ring-2 ring-neon-600 dark:ring-neon-400'
							: ''} {setlistItems.length === 0
							? 'border-2 border-dashed border-surface-300 p-8 dark:border-surface-700'
							: ''}"
						use:dndzone={{
							items: setlistItems,
							flipDurationMs,
							type: 'setlist-songs'
						}}
						onconsider={handleSetlistConsider}
						onfinalize={handleSetlistFinalize}
					>
						{#each setlistItems as song (song.id)}
							<div class="mb-1.5">
								{#if song.song_id === null && song.gap_seconds != null}
									<SetlistGapRow
										gap={song}
										onDurationChange={handleGapDurationChange}
										onLabelChange={handleGapLabelChange}
										onRemove={handleRemoveSong}
									/>
								{:else}
									<SetlistSongRow {song} onRemove={handleRemoveSong} />
								{/if}
							</div>
						{/each}
					</div>
					{#if setlistItems.length === 0}
						<div
							class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
						>
							<p class="text-sm text-surface-500 dark:text-surface-300">
								<span class="hidden md:inline">Drag songs here to build your setlist</span>
								<span class="md:hidden">Nothing in this set yet</span>
							</p>
							<p class="mt-1 text-xs text-surface-500 md:hidden dark:text-surface-300">
								Open the Library tab and tap + to add songs
							</p>
						</div>
					{/if}
				</div>

				<!-- Add gap: timed break block (e.g. 30s breather between tunes) -->
				<div class="mt-3 flex justify-center">
					<button
						onclick={handleAddGap}
						class="focus-live flex items-center gap-1.5 rounded-lg border border-dashed border-surface-300 px-3 py-1.5 text-sm font-medium text-surface-500 transition-colors hover:border-surface-400 hover:text-surface-700 dark:border-surface-600 dark:text-surface-300 dark:hover:border-surface-500 dark:hover:text-surface-100"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="14"
							height="14"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="M12 5v14M5 12h14" />
						</svg>
						Add gap
					</button>
				</div>
			</div>
		</div>
	</div>

	<!-- Timing bar (sticky bottom, always visible) -->
	<TimingBar
		{setlistItems}
		targetSeconds={data.setlist.target_seconds}
		transitionSeconds={data.setlist.transition_seconds}
		onTargetChange={handleTargetChange}
		onTransitionChange={handleTransitionChange}
	/>
</div>

<Toast bind:this={toast} />
