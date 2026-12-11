-- ============================================================================
-- Riffs: a deck of short ideas on a demo, beside its versions
-- ============================================================================
-- A demo's versions are one history of the song (v1, v2, …). A riff is a sketch
-- next to it that anyone in the band adds: a chorus idea, another intro, an
-- answer to someone else's riff. Riffs get a table of their own so one never
-- becomes "the latest version" anywhere that reads versions (the demos list,
-- Home, practice).
--
-- Additive and safe to push before the code that uses it: the deployed app only
-- ever writes comments with a version_id, and nothing writes a riff until the
-- new code ships.

-- ----------------------------------------------------------------------------
-- 1. The riffs
-- ----------------------------------------------------------------------------
-- The audio sits with the versions in the private `tracks` bucket, under the
-- band's folder, so storage's policies and the upload flow need nothing new.
create table public.track_riffs (
  id uuid default gen_random_uuid() primary key,
  track_id uuid references public.tracks(id) on delete cascade not null,
  name text not null check (btrim(name) <> '' and char_length(name) <= 80),
  storage_path text not null unique check (storage_path like 'bands/%/tracks/%'),
  file_name text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  duration_seconds double precision check (duration_seconds is null or duration_seconds > 0),
  waveform_peaks jsonb check (waveform_peaks is null or jsonb_typeof(waveform_peaks) = 'array'),
  -- Who played it. Null once they've deleted their account.
  recorded_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz default now() not null
);

create index track_riffs_track_id_idx on public.track_riffs (track_id, created_at);
create index track_riffs_recorded_by_idx on public.track_riffs (recorded_by);

alter table public.track_riffs enable row level security;

create policy "Band members can view riffs"
  on public.track_riffs for select to authenticated
  using (track_id in (
    select id from public.tracks
    where band_id in (select unnest(public.user_band_ids()))
  ));

-- Anyone in the band adds a riff to any of its demos, as themselves, with the
-- audio in that band's folder
create policy "Band members can add riffs"
  on public.track_riffs for insert to authenticated
  with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1 from public.tracks t
      where t.id = track_id
        and t.band_id in (select unnest(public.user_band_ids()))
        and storage_path like 'bands/' || t.band_id::text || '/tracks/%'
    )
  );

-- A riff is its player's to rename or remove while they're in the band, and the
-- band owner's, as with charts
create policy "Recorder or band owner can rename riffs"
  on public.track_riffs for update to authenticated
  using (
    (
      recorded_by = (select auth.uid())
      and track_id in (
        select id from public.tracks
        where band_id in (select unnest(public.user_band_ids()))
      )
    )
    or track_id in (
      select id from public.tracks
      where band_id in (select id from public.bands where owner_id = (select auth.uid()))
    )
  );

create policy "Recorder or band owner can remove riffs"
  on public.track_riffs for delete to authenticated
  using (
    (
      recorded_by = (select auth.uid())
      and track_id in (
        select id from public.tracks
        where band_id in (select unnest(public.user_band_ids()))
      )
    )
    or track_id in (
      select id from public.tracks
      where band_id in (select id from public.bands where owner_id = (select auth.uid()))
    )
  );

-- Only the name changes after the fact
revoke update on table public.track_riffs from authenticated;
grant update (name) on table public.track_riffs to authenticated;

-- ----------------------------------------------------------------------------
-- 2. A new riff brings its demo up the list
-- ----------------------------------------------------------------------------
-- Only a demo's creator or the band owner can update the demo itself, so this
-- is done for whoever added the riff.
create or replace function public.touch_track_for_riff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tracks set updated_at = now() where id = new.track_id;
  return new;
end;
$$;

revoke all on function public.touch_track_for_riff() from public, anon, authenticated;

create trigger track_riffs_touch_track
  after insert on public.track_riffs
  for each row execute function public.touch_track_for_riff();

-- ----------------------------------------------------------------------------
-- 3. Comments on a riff
-- ----------------------------------------------------------------------------
-- A comment hangs off a version or a riff, never both. Everything else about
-- comments (replies, tags, reactions, who can delete) is unchanged; reactions'
-- policies only ask whether the comment can be seen, so they follow on their own.
alter table public.track_comments
  alter column version_id drop not null,
  add column riff_id uuid references public.track_riffs(id) on delete cascade,
  add constraint track_comments_on_one check (num_nonnulls(version_id, riff_id) = 1);

create index track_comments_riff_id_idx on public.track_comments (riff_id);

-- The same four policies, finding the band through the version or the riff
drop policy "Band members can view track comments" on public.track_comments;
create policy "Band members can view track comments"
  on public.track_comments for select to authenticated
  using (
    version_id in (
      select v.id from public.track_versions v
      join public.tracks t on t.id = v.track_id
      where t.band_id in (select unnest(public.user_band_ids()))
    )
    or riff_id in (
      select r.id from public.track_riffs r
      join public.tracks t on t.id = r.track_id
      where t.band_id in (select unnest(public.user_band_ids()))
    )
  );

drop policy "Band members can add track comments" on public.track_comments;
create policy "Band members can add track comments"
  on public.track_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      version_id in (
        select v.id from public.track_versions v
        join public.tracks t on t.id = v.track_id
        where t.band_id in (select unnest(public.user_band_ids()))
      )
      or riff_id in (
        select r.id from public.track_riffs r
        join public.tracks t on t.id = r.track_id
        where t.band_id in (select unnest(public.user_band_ids()))
      )
    )
  );

drop policy "Band members can resolve track comments" on public.track_comments;
create policy "Band members can resolve track comments"
  on public.track_comments for update to authenticated
  using (
    version_id in (
      select v.id from public.track_versions v
      join public.tracks t on t.id = v.track_id
      where t.band_id in (select unnest(public.user_band_ids()))
    )
    or riff_id in (
      select r.id from public.track_riffs r
      join public.tracks t on t.id = r.track_id
      where t.band_id in (select unnest(public.user_band_ids()))
    )
  )
  with check (resolved_by is null or resolved_by = (select auth.uid()));

drop policy "Author or band owner can delete track comments" on public.track_comments;
create policy "Author or band owner can delete track comments"
  on public.track_comments for delete to authenticated
  using (
    author_id = (select auth.uid())
    or version_id in (
      select v.id from public.track_versions v
      join public.tracks t on t.id = v.track_id
      where t.band_id in (select id from public.bands where owner_id = (select auth.uid()))
    )
    or riff_id in (
      select r.id from public.track_riffs r
      join public.tracks t on t.id = r.track_id
      where t.band_id in (select id from public.bands where owner_id = (select auth.uid()))
    )
  );

-- A comment on a riff tells the band like one on a version. Unchanged but for
-- where the demo is found.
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
  from public.tracks t
  where t.id = coalesce(
    (select v.track_id from public.track_versions v where v.id = new.version_id),
    (select r.track_id from public.track_riffs r where r.id = new.riff_id)
  );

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

-- ----------------------------------------------------------------------------
-- 4. A new riff tells the rest of the band
-- ----------------------------------------------------------------------------
-- A removed riff takes its notifications with it. `detail` keeps the name as it
-- was added.
alter table public.notifications
  add column riff_id uuid references public.track_riffs(id) on delete cascade;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications drop constraint notifications_subject;
alter table public.notifications
  add constraint notifications_kind_check check (
    kind in (
      'comment', 'reply', 'mention',
      'event_added', 'event_moved', 'event_cancelled',
      'riff_added'
    )
  ),
  add constraint notifications_subject check (
    (kind in ('comment', 'reply', 'mention') and track_id is not null and comment_id is not null)
    or (kind in ('event_added', 'event_moved', 'event_cancelled') and detail is not null)
    or (kind = 'riff_added' and track_id is not null and riff_id is not null)
  );

create index notifications_riff_id_idx on public.notifications (riff_id);

-- Skipped inside a cascade, as the calendar's are: nothing inserts a riff from
-- another trigger today, and a band on its way out shouldn't be told anything.
create or replace function public.notify_track_riff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_band_id uuid;
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  select t.band_id into v_band_id from public.tracks t where t.id = new.track_id;
  if v_band_id is null then
    return new;
  end if;

  insert into public.notifications (user_id, actor_id, band_id, track_id, riff_id, kind, detail)
  select m.user_id, new.recorded_by, v_band_id, new.track_id, new.id, 'riff_added',
    jsonb_build_object('name', new.name)
  from public.band_members m
  where m.band_id = v_band_id
    and m.user_id is distinct from new.recorded_by;

  return new;
exception
  when others then
    raise warning 'notify_track_riff failed for riff %: %', new.id, sqlerrm;
    return new;
end;
$$;

revoke all on function public.notify_track_riff() from public, anon, authenticated;

create trigger track_riffs_notify
  after insert on public.track_riffs
  for each row execute function public.notify_track_riff();
