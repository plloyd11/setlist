<script lang="ts" module>
	import type { TrackComment, Profile } from '#lib/types/database.js';
	import type { ReactionRow, ReactionSummary } from '#lib/utils/reactions.js';

	export type EnrichedComment = TrackComment & {
		author_name: string;
		author_logo_url: string | null;
		reactions: ReactionSummary[];
		/** Who the body tags, by the name they go by now */
		tagged: { id: string; name: string }[];
	};

	export type ProfileMap = Record<string, Pick<Profile, 'id' | 'display_name' | 'logo_url'>>;
</script>

<script lang="ts">
	import { memberName } from '#lib/utils/memberName.js';
	import { summarizeReactions } from '#lib/utils/reactions.js';
	import CommentItem from './CommentItem.svelte';

	let {
		comments,
		reactions = [],
		profiles,
		currentUserId,
		isOwner,
		currentTime,
		onseek,
		onreply,
		onreact,
		ondelete
	}: {
		comments: TrackComment[];
		/** Every reaction on these comments, one row per person per emoji */
		reactions?: ReactionRow[];
		profiles: ProfileMap;
		currentUserId: string;
		isOwner: boolean;
		currentTime: number;
		onseek: (time: number) => void;
		onreply: (comment: EnrichedComment) => void;
		onreact: (comment: EnrichedComment, emoji: string) => void;
		ondelete: (comment: EnrichedComment) => void;
	} = $props();

	let flashedId = $state<string | null>(null);

	function enrich(comment: TrackComment): EnrichedComment {
		const author = comment.author_id ? profiles[comment.author_id] : null;
		return {
			...comment,
			author_name: memberName(author),
			author_logo_url: author?.logo_url ?? null,
			reactions: summarizeReactions(reactions, comment.id, currentUserId, (id) => ({
				name: memberName(profiles[id]),
				logoUrl: profiles[id]?.logo_url ?? null
			})),
			// No name, nothing to find in the text. Comments from before tagging have none.
			tagged: (comment.mentions ?? []).flatMap((id) => {
				const name = profiles[id]?.display_name?.trim();
				return name ? [{ id, name }] : [];
			})
		};
	}

	// General comments first, then timestamped in playback order
	let topLevel = $derived(
		comments
			.filter((c) => c.parent_id === null)
			.map(enrich)
			.sort((a, b) => {
				if (a.timestamp_seconds === null && b.timestamp_seconds === null) {
					return a.created_at.localeCompare(b.created_at);
				}
				if (a.timestamp_seconds === null) return -1;
				if (b.timestamp_seconds === null) return 1;
				return a.timestamp_seconds - b.timestamp_seconds;
			})
	);

	let repliesByParent = $derived.by(() => {
		const map = new Map<string, EnrichedComment[]>();
		for (const c of comments) {
			if (c.parent_id !== null) {
				const list = map.get(c.parent_id) ?? [];
				list.push(enrich(c));
				map.set(c.parent_id, list);
			}
		}
		for (const list of map.values()) {
			list.sort((a, b) => a.created_at.localeCompare(b.created_at));
		}
		return map;
	});

	// Highlight the most recent timestamped comment at/behind the playhead
	let highlightedId = $derived.by(() => {
		let id: string | null = null;
		for (const c of topLevel) {
			if (c.timestamp_seconds !== null && c.timestamp_seconds <= currentTime) {
				id = c.id;
			}
		}
		return id;
	});

	function canDelete(comment: EnrichedComment): boolean {
		return isOwner || comment.author_id === currentUserId;
	}

	export function scrollToComment(id: string) {
		const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		document
			.getElementById(`track-comment-${id}`)
			?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
		flashedId = id;
		setTimeout(() => {
			if (flashedId === id) flashedId = null;
		}, 1500);
	}
</script>

{#if topLevel.length === 0}
	<p class="py-6 text-sm text-surface-500 dark:text-surface-300">
		No feedback yet. Play the demo and pin a comment at any moment.
	</p>
{:else}
	<!-- A cue list, in the order the song plays: rows on hairlines, each led by its
	     moment. Replies hang under what they answer, on a thread line. -->
	<ol
		class="divide-y divide-surface-200 border-y border-surface-200 dark:divide-surface-800 dark:border-surface-800"
	>
		{#each topLevel as comment (comment.id)}
			{@const replies = repliesByParent.get(comment.id) ?? []}
			<li class="py-1.5">
				<CommentItem
					{comment}
					{currentUserId}
					canDelete={canDelete(comment)}
					highlighted={comment.id === highlightedId}
					flashed={comment.id === flashedId}
					{onseek}
					{onreply}
					{onreact}
					{ondelete}
				/>
				{#if replies.length > 0}
					<ol
						class="mt-0.5 mb-1.5 ml-[4.75rem] border-l border-surface-200 pl-1 dark:border-surface-800"
					>
						{#each replies as reply (reply.id)}
							<li>
								<CommentItem
									comment={reply}
									isReply
									{currentUserId}
									flashed={reply.id === flashedId}
									canDelete={canDelete(reply)}
									{onseek}
									{onreact}
									{ondelete}
								/>
							</li>
						{/each}
					</ol>
				{/if}
			</li>
		{/each}
	</ol>
{/if}
