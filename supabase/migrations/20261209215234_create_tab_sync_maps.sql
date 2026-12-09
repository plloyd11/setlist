-- ============================================================================
-- A tab lined up with a recording: which bar lands where in the audio, so the tab
-- player's cursor follows the record at any speed and through the loop.
--
-- One map per chart and mix. Every mix of a song has its own offsets (a count-in
-- here, a trimmed intro there), so a map belongs to the pair. `points` is a list of
-- alphaTab's FlatSyncPoint: { barIndex, barPosition, barOccurence, millisecondOffset }.
-- Its shape is checked by the app (src/lib/server/tabSync.ts); here only that it's a
-- list, and not an enormous one.
--
-- Shared with the band, like the chart: one person lines it up and everyone's tab
-- follows. Anyone who can see the song can change it, and the last save wins.
-- `song_id` is carried so the policies can test it directly; the checks below hold it
-- to the chart's and the mix's own song.
--
-- Additive only: the deployed app doesn't know this table, and nothing else changes.
-- Since 2026-10-30 Supabase no longer exposes new public tables automatically, so the
-- grants are explicit.
-- ============================================================================

set lock_timeout = '5s';

create table public.tab_sync_maps (
  song_file_id uuid not null references public.song_files(id) on delete cascade,
  song_audio_id uuid not null references public.song_audio(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  points jsonb not null
    check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) between 1 and 2000),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (song_file_id, song_audio_id)
);

-- The practice page loads a song's maps; deleting a mix cascades by its id
create index tab_sync_maps_song_id_idx on public.tab_sync_maps (song_id);
create index tab_sync_maps_song_audio_id_idx on public.tab_sync_maps (song_audio_id);

alter table public.tab_sync_maps enable row level security;

-- Who can see the song: its owner, and members of a band it's in. The same test as
-- the charts' own select policy.
create policy "Song owner and band members can view tab sync maps"
  on public.tab_sync_maps for select to authenticated
  using (
    song_id in (select id from public.songs where user_id = (select auth.uid()))
    or song_id in (
      select bs.song_id from public.band_songs bs
      where bs.band_id in (select unnest(public.user_band_ids()))
    )
  );

create policy "Song owner and band members can add tab sync maps"
  on public.tab_sync_maps for insert to authenticated
  with check (
    updated_by = (select auth.uid())
    and (
      song_id in (select id from public.songs where user_id = (select auth.uid()))
      or song_id in (
        select bs.song_id from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
    and exists (
      select 1 from public.song_files f
      where f.id = song_file_id and f.song_id = tab_sync_maps.song_id
    )
    and exists (
      select 1 from public.song_audio a
      where a.id = song_audio_id and a.song_id = tab_sync_maps.song_id
    )
  );

create policy "Song owner and band members can update tab sync maps"
  on public.tab_sync_maps for update to authenticated
  using (
    song_id in (select id from public.songs where user_id = (select auth.uid()))
    or song_id in (
      select bs.song_id from public.band_songs bs
      where bs.band_id in (select unnest(public.user_band_ids()))
    )
  )
  with check (
    updated_by = (select auth.uid())
    and (
      song_id in (select id from public.songs where user_id = (select auth.uid()))
      or song_id in (
        select bs.song_id from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
    and exists (
      select 1 from public.song_files f
      where f.id = song_file_id and f.song_id = tab_sync_maps.song_id
    )
    and exists (
      select 1 from public.song_audio a
      where a.id = song_audio_id and a.song_id = tab_sync_maps.song_id
    )
  );

create policy "Song owner and band members can delete tab sync maps"
  on public.tab_sync_maps for delete to authenticated
  using (
    song_id in (select id from public.songs where user_id = (select auth.uid()))
    or song_id in (
      select bs.song_id from public.band_songs bs
      where bs.band_id in (select unnest(public.user_band_ids()))
    )
  );

revoke all on public.tab_sync_maps from anon;
grant select, insert, update, delete on public.tab_sync_maps to authenticated, service_role;
