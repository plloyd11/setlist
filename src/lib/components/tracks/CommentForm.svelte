<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDuration } from '#lib/utils/duration.js';
	import { tick } from 'svelte';
	import type { TrackComment } from '#lib/types/database.js';
	import { matchTaggable, tagLookup, taggedIds, type Taggable } from '#lib/utils/mentions.js';

	let {
		versionId,
		riffId = null,
		currentTime,
		replyTo = null,
		members = [],
		oncancelreply,
		onposted
	}: {
		versionId: string;
		/** A riff from the deck is playing: the comment is on it, not on the version */
		riffId?: string | null;
		currentTime: number;
		/** Bandmates who can be tagged with an @: everyone but the one writing */
		members?: Taggable[];
		replyTo?: (TrackComment & { author_name: string }) | null;
		oncancelreply?: () => void;
		onposted?: () => void;
	} = $props();

	let body = $state('');
	// Frozen at capture time — never derived from the live playhead, so the pin
	// can't drift to wherever the song happens to be when the user hits submit
	let pinnedAt = $state<number | null>(null);
	let userUnpinned = $state(false);
	let submitting = $state(false);
	let error = $state('');

	// Capture the moment that prompted the note: when the user starts writing
	// mid-playback. Before any playback there's nothing to pin yet, and a
	// deliberately removed pin stays removed.
	function captureOnFocus() {
		if (replyTo === null && pinnedAt === null && !userUnpinned && currentTime > 0) {
			pinnedAt = currentTime;
		}
	}

	function pinNow() {
		pinnedAt = currentTime;
		userUnpinned = false;
	}

	function removePin() {
		pinnedAt = null;
		userUnpinned = true;
	}

	// Replies thread under their parent; only top-level comments carry a timestamp
	let effectiveTimestamp = $derived(replyTo === null ? pinnedAt : null);

	// Tagging: an @ opens the band's names under the field, and picking one writes the
	// name into the comment. Who's tagged is read back off the text when it's sent, so
	// a name typed out in full counts, and one deleted again doesn't.
	const uid = $props.id();
	let textarea = $state<HTMLTextAreaElement | null>(null);
	let lookup = $state<{ start: number; query: string } | null>(null);
	let active = $state(0);
	let matches = $derived(lookup ? matchTaggable(members, lookup.query) : []);
	let mentions = $derived(taggedIds(body, members));

	/** Where the caret is decides what's being looked up, so it's read on every move */
	function look() {
		const caret = textarea?.selectionStart ?? body.length;
		const found = members.length > 0 ? tagLookup(body.slice(0, caret)) : null;
		if (found?.query !== lookup?.query) active = 0;
		lookup = found;
	}

	async function tag(member: Taggable) {
		if (!lookup || !textarea) return;
		const caret = textarea.selectionStart;
		const written = `@${member.name} `;
		body = body.slice(0, lookup.start) + written + body.slice(caret);
		const at = lookup.start + written.length;
		lookup = null;
		await tick();
		textarea.focus();
		textarea.setSelectionRange(at, at);
	}

	function keys(event: KeyboardEvent) {
		if (matches.length === 0) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + matches.length) % matches.length;
		} else if (event.key === 'Enter' || event.key === 'Tab') {
			event.preventDefault();
			void tag(matches[Math.min(active, matches.length - 1)]);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			lookup = null;
		}
	}
</script>

<form
	method="POST"
	action="?/addComment"
	use:enhance={() => {
		submitting = true;
		return async ({ result, update }) => {
			submitting = false;
			if (result.type === 'success') {
				body = '';
				lookup = null;
				error = '';
				pinnedAt = null;
				userUnpinned = false;
				onposted?.();
				// Stay on the version or riff being listened to: Kit would otherwise land on
				// the action's URL, which carries none of the page's query
				await update({ reset: true, navigate: false });
			} else if (result.type === 'failure') {
				error = String((result.data as { error?: string })?.error ?? 'Failed to post comment');
			}
		};
	}}
	class="space-y-2"
>
	{#if riffId}
		<input type="hidden" name="riff_id" value={riffId} />
	{:else}
		<input type="hidden" name="version_id" value={versionId} />
	{/if}
	{#if replyTo}
		<input type="hidden" name="parent_id" value={replyTo.id} />
		<div
			class="flex items-center justify-between rounded-lg bg-surface-100 px-3 py-1.5 text-xs text-surface-600 dark:bg-surface-800 dark:text-surface-300"
		>
			<span>Replying to {replyTo.author_name}</span>
			<button
				type="button"
				onclick={oncancelreply}
				class="font-medium text-surface-500 hover:text-surface-700 dark:hover:text-surface-300"
			>
				Cancel
			</button>
		</div>
	{/if}
	<input type="hidden" name="timestamp_seconds" value={effectiveTimestamp ?? ''} />
	{#each mentions as id (id)}
		<input type="hidden" name="mentions" value={id} />
	{/each}

	<div class="relative">
		<textarea
			bind:this={textarea}
			name="body"
			bind:value={body}
			rows="2"
			required
			aria-autocomplete="list"
			aria-controls="{uid}-people"
			aria-activedescendant={matches.length > 0 ? `${uid}-person-${active}` : undefined}
			aria-label={replyTo ? 'Reply' : 'Feedback'}
			onfocus={captureOnFocus}
			oninput={look}
			onclick={look}
			onkeyup={(event) => {
				// The arrows move through the list while it's open, and the caret when it isn't
				if (matches.length === 0 || !['ArrowDown', 'ArrowUp'].includes(event.key)) look();
			}}
			onkeydown={keys}
			onblur={() => (lookup = null)}
			placeholder={replyTo
				? 'Write a reply...'
				: members.length > 0
					? 'Leave feedback... @ tags a bandmate'
					: 'Leave feedback...'}
			class="focus-live block w-full rounded-lg border border-surface-300 bg-surface-50 px-3 py-2 text-sm text-surface-900 placeholder-surface-500 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-100 dark:placeholder-surface-300"
		></textarea>
		{#if matches.length > 0}
			<ul
				id="{uid}-people"
				role="listbox"
				aria-label="Bandmates"
				class="absolute top-full left-0 z-20 mt-1 w-64 max-w-full overflow-hidden rounded-lg border border-surface-200 bg-surface-50 shadow-lg dark:border-surface-600 dark:bg-surface-800"
			>
				{#each matches as member, i (member.id)}
					<!-- Reached with the arrow keys from the field, which keeps the focus -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id="{uid}-person-{i}"
						role="option"
						aria-selected={i === active}
						onmousedown={(event) => event.preventDefault()}
						onclick={() => tag(member)}
						onpointerenter={() => (active = i)}
						class="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium text-surface-900 dark:text-surface-100 {i ===
						active
							? 'bg-surface-100 dark:bg-surface-700'
							: ''}"
					>
						<span class="text-surface-500 dark:text-surface-300" aria-hidden="true">@</span>
						<span class="min-w-0 truncate">{member.name}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<div class="flex items-center justify-between">
		{#if replyTo === null}
			{#if pinnedAt !== null}
				<span
					class="inline-flex items-center gap-1.5 rounded-full bg-accent-100 py-0.5 pr-1 pl-2.5 text-xs font-medium text-accent-700 dark:bg-accent-900/40 dark:text-accent-300"
				>
					Pinned at <span class="font-semibold">{formatDuration(Math.round(pinnedAt))}</span>
					<button
						type="button"
						onclick={removePin}
						aria-label="Remove pin"
						class="focus-live flex h-5 w-5 items-center justify-center rounded-full hover:bg-accent-200 dark:hover:bg-accent-900/60"
					>
						<svg
							width="10"
							height="10"
							viewBox="0 0 10 10"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
						>
							<path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
						</svg>
					</button>
				</span>
			{:else}
				<button
					type="button"
					onclick={pinNow}
					class="focus-live text-sm font-medium text-surface-600 hover:text-surface-900 dark:text-surface-300 dark:hover:text-surface-100"
				>
					Pin at <span>{formatDuration(Math.round(currentTime))}</span>
				</button>
			{/if}
		{:else}
			<span></span>
		{/if}
		<button
			type="submit"
			disabled={!body.trim() || submitting}
			class="rounded-lg bg-accent-500 px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-accent-600 disabled:opacity-50 disabled:hover:bg-accent-500"
		>
			{replyTo ? 'Reply' : 'Comment'}
		</button>
	</div>

	{#if error}
		<p role="alert" class="text-sm text-danger-600 dark:text-danger-300">{error}</p>
	{/if}
</form>
