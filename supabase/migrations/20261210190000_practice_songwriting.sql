-- ============================================================================
-- Songwriting: a fourth kind of practice time
-- ============================================================================
-- Time spent writing (on Ideas, in free play, or added by hand on the Log) is
-- its own kind, so the log can count it apart from playing songs. It may carry
-- a song_id, for the song being written, and still count as writing.
--
-- Additive and safe to push before the code that writes it: the deployed app
-- only writes the three kinds it already knows.
alter table public.practice_session_items
  drop constraint practice_session_items_kind_check;

alter table public.practice_session_items
  add constraint practice_session_items_kind_check
  check (kind in ('song', 'exercise', 'skill', 'songwriting'));
