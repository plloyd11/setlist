<script lang="ts">
	import { UNNAMED_MEMBER } from '#lib/utils/memberName.js';
	import { formatDuration } from '#lib/utils/duration.js';
	import { splitTags } from '#lib/utils/mentions.js';
	import type { EnrichedComment } from './CommentList.svelte';
	import ReactionPicker from './ReactionPicker.svelte';

	/**
	 * One comment as a row of the cue list. A top-level comment leads with the moment
	 * it's pinned to, which seeks there; a reply has no moment of its own.
	 */
	let {
		comment,
		isReply = false,
		currentUserId = null,
		canDelete,
		highlighted = false,
		flashed = false,
		onseek,
		onreply,
		onreact,
		ondelete
	}: {
		comment: EnrichedComment;
		isReply?: boolean;
		/** So a tag of the person reading stands out from a tag of someone else */
		currentUserId?: string | null;
		canDelete: boolean;
		highlighted?: boolean;
		flashed?: boolean;
		onseek: (time: number) => void;
		onreply?: (comment: EnrichedComment) => void;
		/** Flip one emoji on this comment for the person looking */
		onreact: (comment: EnrichedComment, emoji: string) => void;
		ondelete: (comment: EnrichedComment) => void;
	} = $props();

	/** Faces beside an emoji before the rest become a number */
	const FACES = 3;

	const initialOf = (name: string) =>
		name === UNNAMED_MEMBER ? '?' : name.charAt(0).toUpperCase();
	let parts = $derived(splitTags(comment.body, comment.tagged));
	let timeLabel = $derived(
		new Date(comment.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
	);

	const action =
		'focus-live rounded px-1.5 py-1.5 text-xs font-medium text-surface-500 hover:text-surface-800 dark:text-surface-300 dark:hover:text-surface-100';
</script>

<!-- The wash is the live signal: the comment the playhead is in, or the one just asked for -->
<div
	id="track-comment-{comment.id}"
	class="flex gap-3 rounded-lg px-2 transition-colors duration-150 {isReply ? 'py-1.5' : 'py-2'}
		{flashed
		? 'bg-neon-500/15 dark:bg-neon-400/15'
		: highlighted
			? 'bg-neon-500/8 dark:bg-neon-400/8'
			: ''}"
>
	{#if !isReply}
		<!-- The moment: a fixed slot, so every comment's text starts on the same line -->
		<div class="flex w-12 shrink-0 justify-end pt-0.5">
			{#if comment.timestamp_seconds !== null}
				<button
					type="button"
					onclick={() => onseek(comment.timestamp_seconds ?? 0)}
					title="Go to this moment"
					class="focus-live h-6 rounded-md px-1.5 font-display text-sm leading-none font-bold transition-colors duration-150 {highlighted
						? 'bg-neon-500/20 text-neon-700 dark:bg-neon-400/20 dark:text-neon-300'
						: 'bg-accent-100 text-accent-800 hover:bg-accent-200 dark:bg-accent-900/40 dark:text-accent-300 dark:hover:bg-accent-900/70'}"
				>
					{formatDuration(Math.round(comment.timestamp_seconds))}
				</button>
			{:else}
				<span class="pt-1 text-xs text-surface-500 dark:text-surface-300">Note</span>
			{/if}
		</div>
	{/if}

	{#if comment.author_logo_url}
		<img
			src={comment.author_logo_url}
			alt=""
			class="shrink-0 rounded-full object-cover {isReply ? 'h-6 w-6' : 'h-7 w-7'}"
		/>
	{:else}
		<div
			aria-hidden="true"
			class="flex shrink-0 items-center justify-center rounded-full bg-accent-100 text-xs font-semibold text-accent-700 dark:bg-surface-700 dark:text-surface-300 {isReply
				? 'h-6 w-6'
				: 'h-7 w-7'}"
		>
			{initialOf(comment.author_name)}
		</div>
	{/if}

	<div class="min-w-0 flex-1">
		<div class="flex flex-wrap items-baseline gap-x-2">
			<span class="text-sm font-semibold text-surface-900 dark:text-surface-100">
				{comment.author_name}
			</span>
			<span class="text-xs text-surface-500 dark:text-surface-300">{timeLabel}</span>
		</div>

		<!-- One line of markup: the paragraph keeps its white space, so breaks in here would show -->
		<p
			class="mt-0.5 max-w-prose text-sm whitespace-pre-wrap text-surface-700 dark:text-surface-200"
		>
			{#each parts as part, i (i)}{#if part.tagged}<span
						data-testid="comment-tag"
						class="rounded font-semibold {part.tagged === currentUserId
							? 'bg-accent-100 px-1 text-accent-800 dark:bg-accent-900/40 dark:text-accent-300'
							: 'text-accent-700 dark:text-accent-300'}">{part.text}</span
					>{:else}{part.text}{/if}{/each}
		</p>

		<!-- Reactions and the comment's actions share a line: neither is worth one of its own -->
		<div class="mt-1 -mb-1 -ml-1.5 flex flex-wrap items-center gap-x-1 gap-y-1">
			{#each comment.reactions as reaction (reaction.emoji)}
				<!-- A toggle: pressing one adds yours to it, or takes yours back -->
				<button
					type="button"
					data-testid="reaction-chip"
					aria-pressed={reaction.mine}
					aria-label="{reaction.emoji} {reaction.count}: {reaction.names.join(', ')}"
					title={reaction.names.join(', ')}
					onclick={() => onreact(comment, reaction.emoji)}
					class="focus-live ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-full border py-0 pr-1 pl-2 transition-colors duration-150 first:ml-1.5 {reaction.mine
						? 'border-accent-500 bg-accent-100 dark:border-accent-500 dark:bg-accent-900/40'
						: 'border-surface-300 hover:bg-surface-100 dark:border-surface-600 dark:hover:bg-surface-700'}"
				>
					<span class="text-sm leading-none" aria-hidden="true">{reaction.emoji}</span>
					<!-- Who, by face: the newest overlaps the one before -->
					<span class="flex items-center" aria-hidden="true">
						{#each reaction.people.slice(0, FACES) as person, i (person.id)}
							{#if person.logoUrl}
								<img
									src={person.logoUrl}
									alt=""
									class="h-5 w-5 rounded-full object-cover ring-2 ring-surface-50 dark:ring-surface-900 {i >
									0
										? '-ml-1.5'
										: ''}"
								/>
							{:else}
								<span
									class="flex h-5 w-5 items-center justify-center rounded-full bg-surface-200 text-[0.625rem] font-semibold text-surface-700 ring-2 ring-surface-50 dark:bg-surface-600 dark:text-surface-100 dark:ring-surface-900 {i >
									0
										? '-ml-1.5'
										: ''}"
								>
									{initialOf(person.name)}
								</span>
							{/if}
						{/each}
						{#if reaction.count > FACES}
							<span class="ml-1 pr-1 text-xs font-semibold text-surface-700 dark:text-surface-200">
								+{reaction.count - FACES}
							</span>
						{/if}
					</span>
				</button>
			{/each}
			{#if comment.reactions.length > 0}
				<span class="w-1" aria-hidden="true"></span>
			{/if}
			{#if !isReply && onreply}
				<button type="button" onclick={() => onreply(comment)} class={action}>Reply</button>
			{/if}
			<ReactionPicker onpick={(emoji) => onreact(comment, emoji)} />
			{#if canDelete}
				<button
					type="button"
					onclick={() => ondelete(comment)}
					class="focus-live rounded px-1.5 py-1.5 text-xs font-medium text-danger-600 hover:text-danger-700 dark:text-danger-300 dark:hover:text-danger-200"
				>
					Delete
				</button>
			{/if}
		</div>
	</div>
</div>
