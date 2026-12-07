-- ============================================================================
-- Band calendar: gigs, practices, the days members can't make, and a feed
-- ============================================================================
-- Additive and safe to push before the code that reads it. The one change to
-- an existing table is `notifications`, which loosens: the deployed app's
-- notifications page already skips rows without a demo and a comment, so the
-- new kinds are invisible to it until the code that renders them ships.

-- ----------------------------------------------------------------------------
-- 1. Events
-- ----------------------------------------------------------------------------
-- A date and wall-clock times where the band is, like a setlist's gig_date:
-- nothing here is an instant, so nothing shifts with anyone's time zone. No
-- end-after-start check, because a 9pm to 1am gig ends "before" it starts.
create table public.band_events (
  id uuid default gen_random_uuid() primary key,
  band_id uuid references public.bands(id) on delete cascade not null,
  kind text not null check (kind in ('gig', 'practice', 'other')),
  title text check (title is null or (btrim(title) <> '' and char_length(title) <= 120)),
  starts_on date not null,
  start_time time,
  end_time time,
  location text check (location is null or (btrim(location) <> '' and char_length(location) <= 200)),
  notes text check (notes is null or char_length(notes) <= 2000),
  -- A gig can carry the band setlist it'll play. One gig per set.
  setlist_id uuid references public.setlists(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  constraint band_events_end_needs_start check (end_time is null or start_time is not null),
  constraint band_events_setlist_is_gig check (setlist_id is null or kind = 'gig')
);

create unique index band_events_setlist_id_key on public.band_events (setlist_id)
  where setlist_id is not null;
create index band_events_band_starts_on_idx on public.band_events (band_id, starts_on);
create index band_events_created_by_idx on public.band_events (created_by);

alter table public.band_events enable row level security;

-- Anyone in the band can book, move or call off anything: bands are small, and
-- the roles stay owner and member (PROJECT.md).
create policy "Band members can view band events"
  on public.band_events for select to authenticated
  using (band_id in (select unnest(public.user_band_ids())));

create policy "Band members can add band events"
  on public.band_events for insert to authenticated
  with check (
    band_id in (select unnest(public.user_band_ids()))
    and created_by = (select auth.uid())
  );

create policy "Band members can change band events"
  on public.band_events for update to authenticated
  using (band_id in (select unnest(public.user_band_ids())))
  with check (band_id in (select unnest(public.user_band_ids())));

create policy "Band members can remove band events"
  on public.band_events for delete to authenticated
  using (band_id in (select unnest(public.user_band_ids())));

revoke all on public.band_events from anon, authenticated;
grant select, insert, delete on public.band_events to authenticated;
grant update (kind, title, starts_on, start_time, end_time, location, notes, setlist_id, updated_at)
  on public.band_events to authenticated;
grant all on public.band_events to service_role;

-- ----------------------------------------------------------------------------
-- 2. A gig's setlist belongs to the same band, and carries the gig's date
-- ----------------------------------------------------------------------------
-- Security invoker, so the lookup runs under the caller's RLS: a setlist id
-- from a band they can't see reads as missing.
create or replace function public.check_band_event_setlist()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.setlist_id is not null and not exists (
    select 1 from public.setlists s
    where s.id = new.setlist_id and s.band_id = new.band_id
  ) then
    raise exception 'That setlist is not one of this band''s' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.check_band_event_setlist() from public, anon, authenticated;

create trigger band_events_setlist_same_band
  before insert or update of setlist_id on public.band_events
  for each row execute function public.check_band_event_setlist();

-- The calendar is the one place a gig's date and venue are set: attaching a
-- set, or moving its gig, writes them onto the set, so Home's Next gig board
-- and the printed sheet agree with the calendar. A set taken off a gig (or
-- whose gig is called off) loses the date, unless it has been moved since, so
-- it doesn't linger as a gig of its own. Invoker: members may already update
-- their band's setlists. Skipped inside a cascade (a band or a setlist being
-- deleted), where there's nothing left worth keeping in step.
create or replace function public.sync_band_event_setlist()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  if tg_op in ('UPDATE', 'DELETE')
    and old.setlist_id is not null
    and (tg_op = 'DELETE' or new.setlist_id is distinct from old.setlist_id)
  then
    update public.setlists
    set gig_date = null, updated_at = now()
    where id = old.setlist_id and gig_date = old.starts_on;
  end if;

  if tg_op in ('INSERT', 'UPDATE')
    and new.setlist_id is not null
    and (
      tg_op = 'INSERT'
      or new.setlist_id is distinct from old.setlist_id
      or new.starts_on is distinct from old.starts_on
      or new.location is distinct from old.location
    )
  then
    update public.setlists
    set gig_date = new.starts_on, venue = new.location, updated_at = now()
    where id = new.setlist_id;
  end if;

  return null;
end;
$$;

revoke all on function public.sync_band_event_setlist() from public, anon, authenticated;

create trigger band_events_sync_setlist
  after insert or update or delete on public.band_events
  for each row execute function public.sync_band_event_setlist();

-- ----------------------------------------------------------------------------
-- 3. Days a member can't make
-- ----------------------------------------------------------------------------
-- Blackout only: a day with no row is a day they're free. One row per member
-- per day, so marking or freeing a day is one insert or delete and "is the
-- whole band free" is a plain lookup. Per band: someone in two bands marks
-- each. Rows of a member who has left stay, and loads keep to current members.
create table public.band_unavailable_days (
  id uuid default gen_random_uuid() primary key,
  band_id uuid references public.bands(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  day date not null,
  note text check (note is null or (btrim(note) <> '' and char_length(note) <= 200)),
  created_at timestamptz default now() not null,
  unique (band_id, user_id, day)
);

create index band_unavailable_days_band_day_idx on public.band_unavailable_days (band_id, day);
create index band_unavailable_days_user_id_idx on public.band_unavailable_days (user_id);

alter table public.band_unavailable_days enable row level security;

create policy "Band members can see who's out"
  on public.band_unavailable_days for select to authenticated
  using (band_id in (select unnest(public.user_band_ids())));

create policy "Members mark their own days out"
  on public.band_unavailable_days for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and band_id in (select unnest(public.user_band_ids()))
  );

create policy "Members change their own days out"
  on public.band_unavailable_days for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Members free up their own days"
  on public.band_unavailable_days for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.band_unavailable_days from anon, authenticated;
grant select, insert, delete on public.band_unavailable_days to authenticated;
grant update (note) on public.band_unavailable_days to authenticated;
grant all on public.band_unavailable_days to service_role;

-- A run of days in one go ("away the 14th to the 20th, holiday"), in one
-- transaction. Invoker, so the policies above decide. A day already marked
-- keeps its note unless this one brings a new one.
create or replace function public.mark_band_days_out(
  p_band_id uuid,
  p_from date,
  p_to date,
  p_note text default null
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 365 then
    raise exception 'Pick up to a year of days, first day first' using errcode = '22023';
  end if;

  insert into public.band_unavailable_days (band_id, user_id, day, note)
  select p_band_id, (select auth.uid()), d::date, nullif(btrim(p_note), '')
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as d
  on conflict (band_id, user_id, day)
  do update set note = coalesce(excluded.note, public.band_unavailable_days.note);
end;
$$;

revoke all on function public.mark_band_days_out(uuid, date, date, text) from public, anon;
grant execute on function public.mark_band_days_out(uuid, date, date, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. A private subscribe link per member per band
-- ----------------------------------------------------------------------------
-- Calendar apps can't sign in, so the token in the URL is the key. Resetting
-- the link is a delete and a fresh insert. Only band_id is insertable: the
-- token is always the database's own random one.
create table public.band_calendar_feeds (
  token uuid default gen_random_uuid() primary key,
  band_id uuid references public.bands(id) on delete cascade not null,
  user_id uuid references auth.users(id) on delete cascade not null default auth.uid(),
  created_at timestamptz default now() not null,
  unique (band_id, user_id)
);

create index band_calendar_feeds_user_id_idx on public.band_calendar_feeds (user_id);

alter table public.band_calendar_feeds enable row level security;

create policy "Members read their own feed links"
  on public.band_calendar_feeds for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Members make their own feed links"
  on public.band_calendar_feeds for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and band_id in (select unnest(public.user_band_ids()))
  );

create policy "Members revoke their own feed links"
  on public.band_calendar_feeds for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.band_calendar_feeds from anon, authenticated;
grant select, delete on public.band_calendar_feeds to authenticated;
grant insert (band_id) on public.band_calendar_feeds to authenticated;
grant all on public.band_calendar_feeds to service_role;

-- What a calendar app fetches. Security definer because the request carries
-- no session; the token stands in for one, and only while its owner is still
-- in the band. Events from 60 days back, and band sets with a gig date that no
-- event has taken on, as the calendar page shows them.
create or replace function public.band_calendar_feed(p_token uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_band_id uuid;
  v_band_name text;
  v_since date := (now() at time zone 'utc')::date - 60;
begin
  select f.band_id, b.name into v_band_id, v_band_name
  from public.band_calendar_feeds f
  join public.bands b on b.id = f.band_id
  join public.band_members m on m.band_id = f.band_id and m.user_id = f.user_id
  where f.token = p_token;

  if v_band_id is null then
    return null;
  end if;

  return jsonb_build_object(
    'band', v_band_name,
    'events', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'kind', e.kind,
          'title', e.title,
          'starts_on', e.starts_on,
          'start_time', to_char(e.start_time, 'HH24:MI'),
          'end_time', to_char(e.end_time, 'HH24:MI'),
          'location', e.location,
          'notes', e.notes,
          'setlist', s.name,
          'updated_at', e.updated_at
        )
        order by e.starts_on, e.start_time
      )
      from public.band_events e
      left join public.setlists s on s.id = e.setlist_id
      where e.band_id = v_band_id and e.starts_on >= v_since
    ), '[]'::jsonb),
    'setlists', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'gig_date', s.gig_date,
          'venue', s.venue,
          'updated_at', s.updated_at
        )
        order by s.gig_date
      )
      from public.setlists s
      where s.band_id = v_band_id
        and s.gig_date >= v_since
        and not exists (select 1 from public.band_events e where e.setlist_id = s.id)
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.band_calendar_feed(uuid) from public;
grant execute on function public.band_calendar_feed(uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Notifications learn about the calendar
-- ----------------------------------------------------------------------------
-- A calendar notification has no demo or comment. It carries a snapshot of
-- the event instead (`detail`), so "called off" still reads right once the
-- event is gone.
alter table public.notifications
  alter column track_id drop not null,
  alter column comment_id drop not null,
  add column event_id uuid references public.band_events(id) on delete set null,
  add column detail jsonb;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (
    kind in ('comment', 'reply', 'mention', 'event_added', 'event_moved', 'event_cancelled')
  ),
  add constraint notifications_subject check (
    (kind in ('comment', 'reply', 'mention') and track_id is not null and comment_id is not null)
    or (kind in ('event_added', 'event_moved', 'event_cancelled') and detail is not null)
  );

create index notifications_event_id_idx on public.notifications (event_id);

-- Booking, moving or calling off an event tells the rest of the band. Only a
-- change to when, where or what it is counts as a move: a notes or title edit
-- is quiet. Unread news about the same event is replaced, not stacked: an
-- unread "added" stays "added" with the new details, a second move keeps the
-- first move's "was", and anyone who never read that it was added isn't told
-- it's off. Events more than a day gone are housekeeping, not news. Skipped
-- inside a cascade: deleting a band would otherwise write notifications for a
-- band on its way out, and that fails at the end of the statement, where the
-- handler below can't catch it.
create or replace function public.notify_band_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_cutoff date := (now() at time zone 'utc')::date - 1;
  v_detail jsonb;
  v_id uuid;
begin
  v_id := case when tg_op = 'DELETE' then old.id else new.id end;

  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.starts_on < v_cutoff then return new; end if;

    insert into public.notifications (user_id, actor_id, band_id, event_id, kind, detail)
    select m.user_id, v_actor, new.band_id, new.id, 'event_added',
      jsonb_build_object(
        'kind', new.kind,
        'title', new.title,
        'starts_on', new.starts_on,
        'start_time', to_char(new.start_time, 'HH24:MI'),
        'location', new.location
      )
    from public.band_members m
    where m.band_id = new.band_id and m.user_id is distinct from v_actor;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.starts_on is not distinct from old.starts_on
      and new.start_time is not distinct from old.start_time
      and new.location is not distinct from old.location
      and new.kind is not distinct from old.kind
    then
      return new;
    end if;
    if new.starts_on < v_cutoff and old.starts_on < v_cutoff then return new; end if;

    v_detail := jsonb_build_object(
      'kind', new.kind,
      'title', new.title,
      'starts_on', new.starts_on,
      'start_time', to_char(new.start_time, 'HH24:MI'),
      'location', new.location
    );

    -- Not read that it was added: that row takes the new details
    update public.notifications
    set detail = v_detail
    where event_id = new.id and kind = 'event_added' and read_at is null;

    with earlier as (
      delete from public.notifications n
      where n.event_id = new.id and n.kind = 'event_moved' and n.read_at is null
      returning n.user_id, n.detail
    )
    insert into public.notifications (user_id, actor_id, band_id, event_id, kind, detail)
    select m.user_id, v_actor, new.band_id, new.id, 'event_moved',
      v_detail || case
        when e.user_id is not null then jsonb_build_object(
          'was_starts_on', e.detail -> 'was_starts_on',
          'was_start_time', e.detail -> 'was_start_time'
        )
        else jsonb_build_object(
          'was_starts_on', old.starts_on,
          'was_start_time', to_char(old.start_time, 'HH24:MI')
        )
      end
    from public.band_members m
    left join earlier e on e.user_id = m.user_id
    where m.band_id = new.band_id
      and m.user_id is distinct from v_actor
      and not exists (
        select 1 from public.notifications a
        where a.event_id = new.id and a.user_id = m.user_id
          and a.kind = 'event_added' and a.read_at is null
      );

    return new;
  end if;

  -- DELETE, before the row goes
  if old.starts_on < v_cutoff then return old; end if;

  with unseen as (
    delete from public.notifications n
    where n.event_id = old.id and n.read_at is null
    returning n.user_id, n.kind
  )
  insert into public.notifications (user_id, actor_id, band_id, event_id, kind, detail)
  select m.user_id, v_actor, old.band_id, null, 'event_cancelled',
    jsonb_build_object(
      'kind', old.kind,
      'title', old.title,
      'starts_on', old.starts_on,
      'start_time', to_char(old.start_time, 'HH24:MI'),
      'location', old.location
    )
  from public.band_members m
  where m.band_id = old.band_id
    and m.user_id is distinct from v_actor
    and not exists (select 1 from unseen u where u.user_id = m.user_id and u.kind = 'event_added');

  return old;
exception
  -- Telling people is best effort. It must never be why a change didn't save.
  when others then
    raise warning 'notify_band_event failed for event %: %', v_id, sqlerrm;
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

revoke all on function public.notify_band_event() from public, anon, authenticated;

create trigger band_events_notify
  after insert or update on public.band_events
  for each row execute function public.notify_band_event();

create trigger band_events_notify_cancel
  before delete on public.band_events
  for each row execute function public.notify_band_event();
