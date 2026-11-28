-- ============================================================================
-- Emoji reactions on demo comments
-- ============================================================================
-- Additive: a new table and nothing else. Comments keep their `resolved_at` and
-- `resolved_by` columns, though the app no longer resolves anything: the
-- history stays as it was written.

-- One row per person per emoji per comment, so the same reaction can't be
-- given twice and taking it back is a delete.
create table public.track_comment_reactions (
  comment_id uuid references public.track_comments(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  -- An emoji can be several code points (skin tone, joiners), but not a sentence
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '\s'),
  created_at timestamptz default now() not null,
  primary key (comment_id, user_id, emoji)
);

create index track_comment_reactions_user_id_idx on public.track_comment_reactions (user_id);

alter table public.track_comment_reactions enable row level security;

-- Whoever can read the comment can read its reactions. The subquery runs as
-- the caller, so track_comments' own policy (band members only) decides.
create policy "Band members can view comment reactions"
  on public.track_comment_reactions for select to authenticated
  using (comment_id in (select id from public.track_comments));

create policy "Band members can react to comments"
  on public.track_comment_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and comment_id in (select id from public.track_comments)
  );

create policy "Members can take back their own reactions"
  on public.track_comment_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.track_comment_reactions from anon, authenticated;
grant select, insert, delete on public.track_comment_reactions to authenticated;
grant all on public.track_comment_reactions to service_role;
