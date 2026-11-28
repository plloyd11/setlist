<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Snippet } from 'svelte';
	import type { SupabaseClient } from '@supabase/supabase-js';
	import ProgressBar from '#lib/components/ui/ProgressBar.svelte';
	import { fileExt, putWithProgress } from '#lib/utils/audioUpload.js';
	import {
		MAX_CHART_FILE_SIZE,
		CHART_ACCEPT,
		resolveChartMimeType
	} from '#lib/utils/chartUpload.js';

	let {
		supabase,
		bucket,
		makePath,
		action,
		uploadLabel,
		saveErrorLabel = 'Failed to save file',
		submitDisabled = false,
		dense = false,
		compact = false,
		prompt,
		busy = $bindable(false),
		fields,
		details,
		onsuccess,
		oncancel
	}: {
		supabase: SupabaseClient;
		bucket: string;
		/** Builds the storage object path for the chosen file's extension */
		makePath: (ext: string) => string;
		/** Form action that records the metadata row after the storage PUT */
		action: string;
		uploadLabel: string;
		saveErrorLabel?: string;
		/** Parent gate for the upload button */
		submitDisabled?: boolean;
		/** Tighter spacing for panel contexts */
		dense?: boolean;
		/** One-line add row for the foot of a list. It opens into the chosen file,
		 * `details` and the upload button once something is picked */
		compact?: boolean;
		/** The add row's wording, when the default doesn't fit */
		prompt?: string;
		/** Bindable: true while uploading/saving — parents use it to guard
		 * closes and disable their own inputs */
		busy?: boolean;
		/** Extra hidden inputs rendered inside the metadata form (song_id,
		 * label, ...) */
		fields?: Snippet;
		/** Compact only: visible fields that belong to the chosen file (its label) */
		details?: Snippet;
		/** Full control over the post-save step; default is update({reset:true}). */
		onsuccess?: (
			data: Record<string, unknown>,
			update: (opts?: { reset?: boolean }) => Promise<void>
		) => Promise<void> | void;
		/** Idle-state cancel — renders a Cancel button beside Upload when provided */
		oncancel?: () => void;
	} = $props();

	let file = $state<File | null>(null);
	let phase = $state<'idle' | 'uploading' | 'saving'>('idle');
	let uploadPercent = $state(0);
	let error = $state('');
	let notice = $state('');
	let dragging = $state(false);
	let fileInput: HTMLInputElement | undefined = $state();
	let metaForm: HTMLFormElement;
	let activeXhr: XMLHttpRequest | null = null;
	let cancelRequested = false;

	// Filled in by startUpload() before the hidden form is submitted
	let storagePath = $state('');
	let mimeType = $state('');

	$effect(() => {
		busy = phase !== 'idle';
	});

	function selectFile(f: File) {
		error = '';
		notice = '';
		if (!resolveChartMimeType(f)) {
			error = 'Please upload a PDF, Word doc, Guitar Pro or TuxGuitar file.';
			return;
		}
		if (f.size > MAX_CHART_FILE_SIZE) {
			error = 'File must be under 25MB.';
			return;
		}
		file = f;
	}

	function handleFileSelect(e: Event) {
		const input = e.target as HTMLInputElement;
		const f = input.files?.[0];
		if (f) selectFile(f);
		input.value = '';
	}

	function handleDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		if (busy) return;
		const files = e.dataTransfer?.files;
		const f = files?.[0];
		if (!f) return;
		selectFile(f);
		// Never silently discard the rest of a multi-file drop
		if (!error && files.length > 1) {
			notice = `One file at a time. Using "${f.name}".`;
		}
	}

	async function startUpload() {
		if (!file || busy || submitDisabled) return;
		error = '';
		notice = '';
		const resolved = resolveChartMimeType(file);
		if (!resolved) return;

		phase = 'uploading';
		uploadPercent = 0;
		mimeType = resolved;
		storagePath = makePath(fileExt(file) || 'pdf');

		try {
			// Direct-to-storage upload — only the metadata below goes through the
			// form action (same flow as audio uploads).
			const { data, error: signError } = await supabase.storage
				.from(bucket)
				.createSignedUploadUrl(storagePath);
			if (signError || !data) throw new Error(signError?.message ?? 'Could not start upload');

			await putWithProgress(data.signedUrl, file, mimeType, {
				onprogress: (p) => (uploadPercent = p),
				onxhr: (xhr) => (activeXhr = xhr)
			});
		} catch (e) {
			if (cancelRequested) {
				// User-initiated — clean up the partial object and reset quietly
				cancelRequested = false;
				await removeUploadedObject();
				notice = 'Upload cancelled.';
			} else {
				error = e instanceof Error ? e.message : 'Upload failed. Please try again.';
			}
			phase = 'idle';
			return;
		} finally {
			activeXhr = null;
		}

		phase = 'saving';
		metaForm.requestSubmit();
	}

	async function removeUploadedObject() {
		try {
			await supabase.storage.from(bucket).remove([storagePath]);
		} catch {
			// Best-effort cleanup — orphaned objects are an accepted tradeoff
		}
	}

	/** Lets a parent's own field start the upload, on Enter */
	export function submit() {
		startUpload();
	}

	function openPicker() {
		if (!busy) fileInput?.click();
	}

	function handleZoneKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			openPicker();
		}
	}

	function handleDragOver(e: DragEvent) {
		// Only claim OS file drags: in-app card drags (tracks, folders) must
		// not light up or get swallowed by the upload dropzone
		if (!e.dataTransfer?.types.includes('Files')) return;
		e.preventDefault();
		dragging = true;
	}

	function clearFile() {
		if (busy) return;
		file = null;
		error = '';
		notice = '';
		oncancel?.();
	}

	function formatSize(bytes: number): string {
		return bytes >= 1024 * 1024
			? `${(bytes / (1024 * 1024)).toFixed(1)}MB`
			: `${Math.max(1, Math.round(bytes / 1024))}KB`;
	}

	function handleCancel() {
		if (phase === 'uploading') {
			cancelRequested = true;
			activeXhr?.abort();
		} else if (!busy) {
			oncancel?.();
		}
	}
</script>

<!-- A closed tab kills the upload with no way back — warn while anything is in flight -->
<svelte:window
	onbeforeunload={(e) => {
		if (busy) e.preventDefault();
	}}
/>

<input
	bind:this={fileInput}
	type="file"
	accept={CHART_ACCEPT}
	onchange={handleFileSelect}
	class="hidden"
	disabled={busy}
/>

<!-- Phase changes are announced; the percent stays visual-only (the progressbar
     role carries it) so screen readers aren't spammed 4×/second -->
<p class="sr-only" role="status">
	{phase === 'uploading' ? 'Uploading' : phase === 'saving' ? 'Saving' : ''}
</p>

{#snippet status()}
	{#if phase === 'uploading'}
		<div class="mt-3 space-y-1">
			<ProgressBar percent={uploadPercent} isOver={false} ariaLabel="Upload progress" />
			<p class="text-xs text-surface-500 dark:text-surface-300">
				Uploading... {Math.round(uploadPercent)}%
			</p>
		</div>
	{:else if phase === 'saving'}
		<p class="mt-3 text-sm text-surface-500 dark:text-surface-300">Saving...</p>
	{/if}
{/snippet}

{#snippet messages()}
	{#if error}
		<p role="alert" class="mt-3 text-sm text-danger-600 dark:text-danger-300">{error}</p>
	{:else if notice}
		<p role="status" class="mt-3 text-sm text-surface-600 dark:text-surface-300">{notice}</p>
	{/if}
{/snippet}

{#if compact}
	<!-- An add row for the foot of a list. Picking a file opens it into a card
	     holding the file, the parent's `details` and the upload button, so the
	     form only takes up room once there's something to send -->
	<div
		class={file
			? 'rounded-xl border border-surface-300 bg-surface-100/60 p-3 dark:border-surface-600 dark:bg-surface-900/40'
			: ''}
	>
		<div
			role="button"
			tabindex="0"
			aria-label={file ? `${file.name}, choose a different file` : 'Choose a chart or tab file'}
			aria-disabled={busy}
			class="focus-live flex min-h-11 items-center gap-3 rounded-lg border transition-colors {busy
				? 'cursor-default'
				: 'cursor-pointer'} {file ? 'px-0.5 py-1' : 'px-3.5 py-3'} {dragging
				? 'border-neon-600 bg-neon-50 shadow-glow-neon dark:border-neon-400 dark:bg-neon-900/30'
				: file
					? 'border-transparent hover:bg-surface-200/60 dark:hover:bg-surface-700/40'
					: 'border-dashed border-surface-400 hover:border-accent-500 hover:bg-surface-100/60 dark:border-surface-500 dark:hover:border-accent-400 dark:hover:bg-surface-700/30'}"
			onclick={openPicker}
			onkeydown={handleZoneKeydown}
			ondrop={handleDrop}
			ondragover={handleDragOver}
			ondragleave={() => (dragging = false)}
		>
			<svg
				class="shrink-0 text-surface-400"
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				{#if file}
					<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path
						d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"
					/>
				{:else}
					<path d="M12 5v14M5 12h14" />
				{/if}
			</svg>
			{#if file}
				<span class="min-w-0 flex-1">
					<span class="block truncate text-sm font-medium text-surface-900 dark:text-surface-100">
						{file.name}
					</span>
					<span class="block text-xs text-surface-500 dark:text-surface-300">
						{formatSize(file.size)}
					</span>
				</span>
				{#if !busy}
					<span class="shrink-0 pr-1 text-xs font-medium text-surface-500 dark:text-surface-300">
						Change
					</span>
				{/if}
			{:else}
				<span class="min-w-0">
					<span class="block text-sm font-medium text-surface-900 dark:text-surface-100">
						{prompt ?? 'Add a chart or tab'}
					</span>
					<span class="block text-xs text-surface-500 dark:text-surface-300">
						Drop a file or browse. PDF, Word, Guitar Pro or TuxGuitar, up to 25MB.
					</span>
				</span>
			{/if}
		</div>

		{#if file}
			{@render details?.()}
		{/if}
		{@render status()}
		{@render messages()}

		{#if file}
			<div class="mt-3 flex items-center gap-2">
				<button
					type="button"
					onclick={startUpload}
					disabled={busy || submitDisabled}
					class="focus-live rounded-lg bg-accent-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-accent-600 disabled:opacity-50 disabled:hover:bg-accent-500"
				>
					{uploadLabel}
				</button>
				{#if phase === 'uploading'}
					<button
						type="button"
						onclick={handleCancel}
						class="focus-live rounded-lg px-3 py-2 text-sm text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-100"
					>
						Cancel upload
					</button>
				{:else}
					<button
						type="button"
						onclick={clearFile}
						disabled={busy}
						class="focus-live rounded-lg px-3 py-2 text-sm text-surface-500 hover:text-surface-700 disabled:opacity-50 dark:text-surface-300 dark:hover:text-surface-100"
					>
						Cancel
					</button>
				{/if}
			</div>
		{/if}
	</div>
{:else}
	<div
		role="button"
		tabindex="0"
		aria-label="Choose a chart or tab file"
		class="focus-live relative flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed transition-colors {dense
			? 'min-h-[80px]'
			: 'min-h-[100px]'}
			{dragging
			? 'border-accent-500 bg-accent-50 dark:border-accent-400 dark:bg-accent-900/20'
			: 'border-surface-300 bg-surface-50 hover:border-accent-400 dark:border-surface-600 dark:bg-surface-800/50 dark:hover:border-accent-600'}"
		onclick={openPicker}
		onkeydown={handleZoneKeydown}
		ondrop={handleDrop}
		ondragover={handleDragOver}
		ondragleave={() => (dragging = false)}
	>
		<div class="flex flex-col items-center text-center {dense ? 'gap-1 p-3' : 'gap-2 p-4'}">
			{#if file}
				<span class="text-sm font-medium text-surface-700 dark:text-surface-300">{file.name}</span>
				<span class="text-xs text-surface-500 dark:text-surface-300">
					{(file.size / (1024 * 1024)).toFixed(1)}MB
				</span>
			{:else}
				{#if !dense}
					<svg
						class="h-8 w-8 text-surface-400 dark:text-surface-300"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="1.5"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
						/>
					</svg>
				{/if}
				<span class="text-sm text-surface-500 dark:text-surface-300">
					Click or drag to choose a chart or tab
				</span>
				<span class="text-xs text-surface-500 dark:text-surface-300">
					PDF, Word, Guitar Pro or TuxGuitar (max 25MB)
				</span>
			{/if}
		</div>
	</div>

	{@render status()}
	{@render messages()}

	<div class="mt-3 flex items-center gap-2">
		<button
			type="button"
			onclick={startUpload}
			disabled={!file || busy || submitDisabled}
			class="focus-live rounded-lg bg-accent-500 px-4 py-2 font-semibold text-white shadow-sm hover:bg-accent-600 disabled:opacity-50 disabled:hover:bg-accent-500 {dense
				? 'text-sm'
				: ''}"
		>
			{uploadLabel}
		</button>
		{#if phase === 'uploading'}
			<button
				type="button"
				onclick={handleCancel}
				class="focus-live rounded-lg px-3 py-2 text-sm text-surface-500 hover:text-surface-700 dark:text-surface-300 dark:hover:text-surface-100"
			>
				Cancel upload
			</button>
		{:else if oncancel}
			<button
				type="button"
				onclick={handleCancel}
				disabled={busy}
				class="focus-live rounded-lg px-3 py-2 text-sm text-surface-500 hover:text-surface-700 disabled:opacity-50 dark:text-surface-300 dark:hover:text-surface-100"
			>
				Cancel
			</button>
		{/if}
	</div>
{/if}

<!-- Hidden metadata form — submitted after the storage upload succeeds -->
<form
	bind:this={metaForm}
	method="POST"
	{action}
	class="hidden"
	use:enhance={() => {
		return async ({ result, update }) => {
			if (result.type === 'success' && result.data) {
				phase = 'idle';
				file = null;
				if (onsuccess) {
					await onsuccess(result.data as Record<string, unknown>, update);
				} else {
					await update({ reset: true });
				}
			} else {
				// Metadata insert failed — clean up the already-uploaded file
				await removeUploadedObject();
				phase = 'idle';
				error =
					result.type === 'failure'
						? String((result.data as { error?: string })?.error ?? saveErrorLabel)
						: saveErrorLabel;
			}
		};
	}}
>
	{@render fields?.()}
	<input type="hidden" name="storage_path" value={storagePath} />
	<input type="hidden" name="file_name" value={file?.name ?? ''} />
	<input type="hidden" name="mime_type" value={mimeType} />
	<input type="hidden" name="file_size_bytes" value={file?.size ?? ''} />
</form>
