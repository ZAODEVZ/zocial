-- What people put on their own page. Not on Base, so it can be changed and removed. Only the server reads or writes it.
-- To hide one profile: insert into public.hidden (kind, value, note) values ('profile', '0x...', 'why'). Hiding the person hides it too.
-- To take down one picture: update public.photos set taken_down_at = now() where hash = '...'. Our pages stop showing it at once, the function deletes
-- the file on the next visit by anyone (file_gone_at says when), and that same picture can never be sent again.

-- A picture can now belong to a profile and to no post.
alter table public.photos alter column post_id drop not null;
alter table public.photos add column file_gone_at timestamptz;
create index photos_to_delete on public.photos (hash) where taken_down_at is not null and file_gone_at is null;

create table public.profiles (
  who text primary key check (who ~ '^0x[0-9a-f]{40}$'),
  n bigint not null check (n > 0),                         -- goes up by one with every change, and stays after removing, so an old one can never come back
  on_page boolean not null,                                -- false when the person removed it. Everything below is then empty
  name text not null default '' check (char_length(name) <= 30),
  bio text not null default '' check (char_length(bio) <= 160),
  place text not null default '' check (char_length(place) <= 40),
  links text[] not null default '{}' check (cardinality(links) = 0 or (cardinality(links) <= 4 and array_to_string(links, ' ') !~ '(^| )(?!https://)')),
  song text not null default '' check (song = '' or (song like 'https://%' and length(song) <= 200)),
  pin bigint not null default 0 check (pin >= 0),
  face text not null default '' check (face = '' or face ~ '^[0-9a-f]{64}$'),
  cover text not null default '' check (cover = '' or cover ~ '^[0-9a-f]{64}$'),
  at_ms bigint not null,
  signature text not null check (length(signature) <= 10002), -- proves the last change
  hour_at timestamptz not null default now(),
  hour_times integer not null default 1,
  saved_at timestamptz not null default now(),
  check (on_page or (name = '' and bio = '' and place = '' and links = '{}' and song = '' and pin = 0 and face = '' and cover = ''))
);
create index profiles_by_face on public.profiles (face) where face <> '';
create index profiles_by_cover on public.profiles (cover) where cover <> '';

-- Only the wallet it is about and the reason are kept, never who sent it. Reports stay when the profile changes.
create table public.profile_reports (
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  reason text not null check (reason in ('illegal', 'private', 'hate', 'spam', 'stolen')),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  handled_at timestamptz,
  primary key (who, reason)
);
alter table public.profiles enable row level security;
alter table public.profile_reports enable row level security;
revoke all on public.profiles, public.profile_reports from public, anon, authenticated;
grant select, insert, update, delete on public.profiles, public.profile_reports to service_role;

-- The hidden list can now name a profile on its own, without hiding the person's posts.
alter table public.hidden drop constraint hidden_kind_check;
alter table public.hidden add constraint hidden_kind_check check (kind in ('post', 'person', 'profile'));
alter table public.hidden drop constraint hidden_check;
alter table public.hidden add constraint hidden_check check (
  (kind = 'post' and (value ~ '^[1-9][0-9]{0,14}$' or value ~ '^[1-9][0-9]{0,11}:0x[0-9a-f]{40}$'))
  or (kind = 'person' and (value ~ '^0x[0-9a-f]{40}$' or value ~ '^fid:[1-9][0-9]{0,11}$'))
  or (kind = 'profile' and value ~ '^0x[0-9a-f]{40}$'));

create function public.profile_hidden(p_who text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.hidden where kind in ('person', 'profile') and value = p_who);
$$;
-- {"0x..": {"name": ..}}, only for people who have one that may be shown.
create function public.profiles_of(p_who text[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.who, jsonb_build_object('name', p.name, 'bio', p.bio, 'place', p.place, 'links', to_jsonb(p.links), 'song', p.song, 'pin', p.pin,
    'face', case when exists (select 1 from public.photos f where f.hash = p.face and f.taken_down_at is null) then p.face else '' end,
    'cover', case when exists (select 1 from public.photos f where f.hash = p.cover and f.taken_down_at is null) then p.cover else '' end)), '{}'::jsonb)
  from public.profiles p where p.who = any(p_who) and p.on_page and not public.profile_hidden(p.who);
$$;
create function public.profile_of(p_who text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('n', coalesce((select n from public.profiles where who = p_who), 0), 'hidden', public.profile_hidden(p_who), 'profile', public.profiles_of(array[p_who]) -> p_who);
$$;
-- p_words holds only letters, numbers and spaces: the server takes everything else out.
create function public.profile_find(p_words text) returns jsonb
language sql stable set search_path = '' as $$
  select public.profiles_of(array(select who from public.profiles where on_page and name ilike '%' || p_words || '%' and not public.profile_hidden(who)
    order by (lower(name) = lower(p_words)) desc, length(name), who limit 12));
$$;

-- p_values is null when the person removes it. The number has to be exactly the next one. The very same change sent twice is fine.
create function public.profile_save(p_who text, p_n bigint, p_at bigint, p_signature text, p_values jsonb) returns text
language plpgsql set search_path = '' as $$
declare r public.profiles%rowtype; v jsonb := coalesce(p_values, '{}'::jsonb); same_hour boolean;
begin
  if jsonb_typeof(v) = 'null' then v := '{}'::jsonb; end if;
  perform pg_advisory_xact_lock(hashtext('profile' || p_who));
  select * into r from public.profiles where who = p_who;
  if r.n = p_n and r.signature = p_signature then return 'ok'; end if;
  if p_n <> coalesce(r.n, 0) + 1 then return 'old'; end if;
  same_hour := coalesce(r.hour_at > now() - interval '1 hour', false);
  if same_hour and r.hour_times >= 20 and v <> '{}'::jsonb then return 'slow'; end if; -- removing always works
  insert into public.profiles (who, n, on_page, name, bio, place, links, song, pin, face, cover, at_ms, signature)
  values (p_who, p_n, v <> '{}'::jsonb, coalesce(v ->> 'name', ''), coalesce(v ->> 'bio', ''), coalesce(v ->> 'place', ''),
    array(select jsonb_array_elements_text(coalesce(v -> 'links', '[]'::jsonb))), coalesce(v ->> 'song', ''), coalesce((v ->> 'pin')::bigint, 0),
    coalesce(v ->> 'face', ''), coalesce(v ->> 'cover', ''), p_at, p_signature)
  on conflict (who) do update set n = excluded.n, on_page = excluded.on_page, name = excluded.name, bio = excluded.bio, place = excluded.place, links = excluded.links,
    song = excluded.song, pin = excluded.pin, face = excluded.face, cover = excluded.cover, at_ms = excluded.at_ms, signature = excluded.signature, saved_at = now(),
    hour_at = case when same_hour then r.hour_at else now() end, hour_times = case when same_hour then r.hour_times + 1 else 1 end;
  return 'ok';
end $$;

create function public.profile_report(p_who text, p_reason text) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.profile_reports (who, reason) select who, p_reason from public.profiles where who = p_who and on_page
  on conflict (who, reason) do update set times = least(public.profile_reports.times + 1, 1000000), last_at = now(), handled_at = null;
  return found;
end $$;
-- Of these pictures, the ones that nothing shows any more. One that was taken down stays on the list, so it can never come back.
create function public.profile_loose(p_hashes text[]) returns text[]
language sql stable set search_path = '' as $$
  select array(select hash from public.photos where hash = any(p_hashes) and post_id is null and taken_down_at is null
    and not exists (select 1 from public.profiles where face = hash) and not exists (select 1 from public.profiles where cover = hash));
$$;

revoke all on function public.profile_hidden(text), public.profiles_of(text[]), public.profile_of(text), public.profile_find(text), public.profile_save(text, bigint, bigint, text, jsonb), public.profile_report(text, text), public.profile_loose(text[]) from public, anon, authenticated;
grant execute on function public.profile_hidden(text), public.profiles_of(text[]), public.profile_of(text), public.profile_find(text), public.profile_save(text, bigint, bigint, text, jsonb), public.profile_report(text, text), public.profile_loose(text[]) to service_role;
