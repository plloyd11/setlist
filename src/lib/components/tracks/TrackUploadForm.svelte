<script lang="ts">
	import type { SupabaseClient } from '@supabase/supabase-js';
	import AudioUploadZone from '#lib/components/ui/AudioUploadZone.svelte';

	let {
		bandId,
		trackId = null,
		riff = false,
		folderId = null,
		supabase,
		action = '?/upload',
		source = null,
		initialTitle = '',
		uploadLabel,
		onsuccess,
		oncancel
	}: {
		bandId: string;
		trackId?: string | null;
		/** A riff for the demo's deck, not a version: it needs a name, not a title */
		riff?: boolean;
		folderId?: string | null;
		supabase: SupabaseClient;
		action?: string;
		/** A file to send instead of a picked one: a take off the recorder */
		source?: File | null;
		/** What the title field starts as, for a new demo, or the name for a riff */
		initialTitle?: string;
		/** The button's wording, where "Upload demo" isn't what's happening */
		uploadLabel?: string;
		onsuccess?: (result: { trackId: string; versionNumber?: number; riffId?: string }) => void;
		oncancel?: () => void;
	} = $props();

	// svelte-ignore state_referenced_locally
	let title = $state(initialTitle);
	let busy = $state(false);
</script>

<div
	class="rounded-xl border border-surface-200 bg-surface-50 p-4 dark:border-surface-800 dark:bg-surface-900"
>
	{#if !trackId || riff}
		<input
			type="text"
			bind:value={title}
			placeholder={riff ? 'Riff name...' : 'Demo title...'}
			aria-label={riff ? 'Riff name' : 'Demo title'}
			maxlength={riff ? 80 : undefined}
			disabled={busy}
			class="focus-live mb-3 w-full rounded-lg border border-surface-300 bg-surface-50 px-3 py-2 text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
		/>
	{/if}

	<AudioUploadZone
		{supabase}
		bucket="tracks"
		makePath={(ext) => `bands/${bandId}/tracks/${crypto.randomUUID()}.${ext}`}
		{action}
		{source}
		uploadLabel={uploadLabel ??
			(riff ? 'Add riff' : trackId ? 'Upload new version' : 'Upload demo')}
		saveErrorLabel={riff ? 'Failed to save the riff' : 'Failed to save demo'}
		submitDisabled={(!trackId || riff) && !title.trim()}
		bind:busy
		{oncancel}
		onsuccess={async (data, update) => {
			title = '';
			if (onsuccess) {
				// Parent navigates (goto) — calling update() here would re-run
				// the current page's load and cancel that navigation
				onsuccess(data as { trackId: string; versionNumber?: number; riffId?: string });
			} else {
				await update({ reset: true });
			}
		}}
	>
		{#snippet fields()}
			{#if riff}
				<input type="hidden" name="name" value={title} />
			{:else}
				{#if trackId}
					<input type="hidden" name="track_id" value={trackId} />
				{:else if folderId}
					<input type="hidden" name="folder_id" value={folderId} />
				{/if}
				<input type="hidden" name="title" value={title} />
			{/if}
		{/snippet}
	</AudioUploadZone>
</div>
