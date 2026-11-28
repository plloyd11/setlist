-- ============================================================================
-- Notifications: someone commented on a demo, replied to you, or tagged you
-- ============================================================================
-- Additive and safe to push before the code that reads it: the deployed app
-- inserts comments without `mentions`, which then defaults to none.

-- ----------------------------------------------------------------------------
-- 1. Who a comment tags
-- ----------------------------------------------------------------------------
-- The body keeps the name as typed ("@numba 1"); this holds who was meant, so a
-- renamed member is still the one who was tagged. Set at insert only: the
-- column grant on this table lets nobody update it afterwards.
alter table public.track_comments
  add column mentions uuid[] not null default '{}'
  constraint track_comments_mentions_max check (cardinality(mentions) <= 20);

-- ----------------------------------------------------------------------------
-- 2. One row per recipient per comment
-- ----------------------------------------------------------------------------
create table public.notifications (
  id uuid default gen_random_uuid() primary key,
  -- Who it's for
  user_id uuid references auth.users(id) on delete cascade not null,
  -- Who did it. Null once they've deleted their account.
  actor_id uuid references auth.users(id) on delete set null,
  band_id uuid references public.bands(id) on delete cascade not null,
  track_id uuid references public.tracks(id) on delete cascade not null,
  -- A deleted comment takes its notifications with it
  comment_id uuid references public.track_comments(id) on delete cascade not null,
  -- The most a comment is to its reader: tagged beats replied-to beats commented
  kind text not null check (kind in ('comment', 'reply', 'mention')),
  read_at timestamptz,
  created_at timestamptz default now() not null,
  unique (user_id, comment_id)
);

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_actor_id_idx on public.notifications (actor_id);
create index notifications_band_id_idx on public.notifications (band_id);
create index notifications_track_id_idx on public.notifications (track_id);
create index notifications_comment_id_idx on public.notifications (comment_id);

alter table public.notifications enable row level security;

-- Yours, and only while you're still in the band they came from
create policy "Recipient reads their notifications"
  on public.notifications for select to authenticated
  using (
    (select auth.uid()) = user_id
    and band_id in (select unnest(public.user_band_ids()))
  );

create policy "Recipient marks their notifications read"
  on public.notifications for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Recipient clears their notifications"
  on public.notifications for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Nobody inserts by hand: rows come from the trigger below. Reading is all an
-- account can do to one, apart from marking it read or clearing it.
revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- ----------------------------------------------------------------------------
-- 3. A new comment tells the rest of the band
-- ----------------------------------------------------------------------------
-- Security definer because the author can't write rows for other people. Every
-- other member of the demo's band gets one row. Tags only count for members:
-- an id from outside the band is ignored here, whatever the client sent.
create or replace function public.notify_track_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_track_id uuid;
  v_band_id uuid;
  v_parent_author uuid;
begin
  select t.id, t.band_id into v_track_id, v_band_id
  from public.track_versions v
  join public.tracks t on t.id = v.track_id
  where v.id = new.version_id;

  if v_band_id is null then
    return new;
  end if;

  if new.parent_id is not null then
    select c.author_id into v_parent_author
    from public.track_comments c
    where c.id = new.parent_id;
  end if;

  insert into public.notifications (user_id, actor_id, band_id, track_id, comment_id, kind)
  select
    m.user_id,
    new.author_id,
    v_band_id,
    v_track_id,
    new.id,
    case
      when m.user_id = any (new.mentions) then 'mention'
      when m.user_id = v_parent_author then 'reply'
      else 'comment'
    end
  from public.band_members m
  where m.band_id = v_band_id
    and m.user_id is distinct from new.author_id
  on conflict (user_id, comment_id) do nothing;

  return new;
exception
  -- Telling people is best effort. It must never be why a comment didn't post.
  when others then
    raise warning 'notify_track_comment failed for comment %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.notify_track_comment() from public, anon, authenticated;

create trigger track_comments_notify
  after insert on public.track_comments
  for each row execute function public.notify_track_comment();
