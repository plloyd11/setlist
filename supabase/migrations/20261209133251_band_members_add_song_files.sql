-- ============================================================================
-- Song charts: any member of a band the song is in can add one
--
-- Until now a song's charts and tabs were the owner's to add, and band members
-- could only read them. A chart is the band's working paper, so anyone in a
-- band the song is linked to can now upload one.
--
-- Taking one away stays narrower: the song's owner can rename or delete any
-- chart on it, and a member only the ones they added. song_files gains
-- uploaded_by to tell them apart. It defaults to the caller and the insert
-- policy holds it there, so nobody can file a chart under someone else.
-- Existing rows were all uploaded by the song's owner and are backfilled so.
-- Rows written with the service role (tests) keep it null: owner-managed.
--
-- Storage follows the rows. Upload: the song's owner or a member of a band the
-- song is in. Delete: the owner, or the uploader while still in such a band.
-- The uploader is the object's owner_id, which Storage sets from the token
-- that minted the signed upload URL. The delete action removes the row first,
-- so the storage policy can't look the row up.
--
-- Rehearsal audio (song_audio) is unchanged: owner only.
-- ============================================================================

-- ============================================================================
-- 1. Who added each chart
-- ============================================================================
alter table public.song_files
  add column uploaded_by uuid references auth.users(id) on delete set null
    default auth.uid();

update public.song_files f
set uploaded_by = s.user_id
from public.songs s
where s.id = f.song_id
  and f.uploaded_by is null;

-- ============================================================================
-- 2. Table policies
-- ============================================================================
-- The select policy is unchanged: the owner and members of a band the song is
-- in. Column grants are unchanged too: label is still the only updatable column.

drop policy "Song owner can add song files" on public.song_files;
drop policy "Song owner can update song files" on public.song_files;
drop policy "Song owner can delete song files" on public.song_files;

create policy "Song owner and band members can add song files"
  on public.song_files for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (
      song_id in (select id from public.songs where user_id = (select auth.uid()))
      or song_id in (
        select bs.song_id from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
  );

create policy "Song owner and uploader can update song files"
  on public.song_files for update to authenticated
  using (
    song_id in (select id from public.songs where user_id = (select auth.uid()))
    or (
      uploaded_by = (select auth.uid())
      and song_id in (
        select bs.song_id from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
  )
  with check (
    song_id in (select id from public.songs where user_id = (select auth.uid()))
    or (
      uploaded_by = (select auth.uid())
      and song_id in (
        select bs.song_id from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
  );

create policy "Song owner and uploader can delete song files"
  on public.song_files for delete to authenticated
  using (
    song_id in (select id from public.songs where user_id = (select auth.uid()))
    or (
      uploaded_by = (select auth.uid())
      and song_id in (
        select bs.song_id from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
  );

create index song_files_uploaded_by_idx on public.song_files(uploaded_by);

-- ============================================================================
-- 3. Storage policies on the 'song-files' bucket
-- ============================================================================
drop policy "Song owner can upload song files" on storage.objects;
drop policy "Song owner can delete song files" on storage.objects;

create policy "Song owner and band members can upload song files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'song-files'
    and (storage.foldername(name))[1] = 'songs'
    and (
      (storage.foldername(name))[2] in (
        select id::text from public.songs where user_id = (select auth.uid())
      )
      or (storage.foldername(name))[2] in (
        select bs.song_id::text from public.band_songs bs
        where bs.band_id in (select unnest(public.user_band_ids()))
      )
    )
  );

create policy "Song owner and uploader can delete song files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'song-files'
    and (storage.foldername(name))[1] = 'songs'
    and (
      (storage.foldername(name))[2] in (
        select id::text from public.songs where user_id = (select auth.uid())
      )
      or (
        owner_id = (select auth.uid())::text
        and (storage.foldername(name))[2] in (
          select bs.song_id::text from public.band_songs bs
          where bs.band_id in (select unnest(public.user_band_ids()))
        )
      )
    )
  );
