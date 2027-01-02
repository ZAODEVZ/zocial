-- Stories in casual mode: a photo, words, or both, for everyone or for friends. Gone after 24 hours, with the file, the views and the hearts.
-- To take one down before that: update public.casual_stories set created_at = now() - interval '2 days' where id = ...
-- Nobody sees it from that moment, and the file is thrown away on the next visit by anyone.
create table public.casual_stories (
  id bigint generated always as identity primary key,
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  body text not null check (length(body) <= 280),
  file text unique check (file ~ '^[0-9a-f-]{36}\.jpg$'),   -- its name in the closed folder "stories". A new name each time, never made from the photo
  seen_by text not null check (seen_by in ('everyone', 'friends')),
  at_ms bigint not null,
  created_at timestamptz not null default now(),
  check (body <> '' or file is not null),
  unique (who, at_ms)
);
create index casual_stories_by_time on public.casual_stories (created_at);
-- Who has seen it. Only its writer can ask for this list, and the app says so to the people who look.
create table public.casual_story_views (
  story_id bigint not null references public.casual_stories (id) on delete cascade,
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  heart boolean not null default false,
  at timestamptz not null default now(),
  primary key (story_id, who)
);
create table public.casual_story_reports (
  story_id bigint not null references public.casual_stories (id) on delete cascade,
  reason text not null check (reason in ('illegal', 'private', 'hate', 'spam', 'stolen')),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  handled_at timestamptz,
  primary key (story_id, reason)
);
alter table public.casual_stories enable row level security;
alter table public.casual_story_views enable row level security;
alter table public.casual_story_reports enable row level security;
revoke all on public.casual_stories, public.casual_story_views, public.casual_story_reports from public, anon, authenticated;
grant select, insert, update, delete on public.casual_stories, public.casual_story_views, public.casual_story_reports to service_role;

-- Not public: a photo opens only through an address the server signs, which stops working within the hour.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('stories', 'stories', false, 600000, array['image/jpeg']);

-- May this person see it, right now? p_who is null for somebody without a wallet.
create function public.casual_story_open(s public.casual_stories, p_who text) returns boolean
language sql stable set search_path = '' as $$
  select s.created_at > now() - interval '24 hours' and (s.seen_by = 'everyone' or s.who = p_who
    or exists (select 1 from public.casual_friends f where f.who = s.who and f.friend = p_who and f.on_list));
$$;

-- 0: already there. -1: too many in the last hour. -2: twenty are up already.
create function public.casual_story_write(p_who text, p_body text, p_file text, p_seen_by text, p_at bigint) returns bigint
language plpgsql set search_path = '' as $$
declare n bigint;
begin
  perform pg_advisory_xact_lock(hashtext('casual' || p_who));
  delete from public.casual_writes where ctid = any (array(select ctid from public.casual_writes where at <= now() - interval '1 hour' for update skip locked));
  if (select count(*) from public.casual_writes where who = p_who) >= 60 then return -1; end if;
  if (select count(*) from public.casual_stories where who = p_who and created_at > now() - interval '24 hours') >= 20 then return -2; end if;
  insert into public.casual_stories (who, body, file, seen_by, at_ms) values (p_who, p_body, p_file, p_seen_by, p_at)
  on conflict (who, at_ms) do nothing returning id into n;
  if n is not null then insert into public.casual_writes (who) values (p_who); end if;
  return coalesce(n, 0);
end $$;

-- Oldest first, so each person's day reads in order. The counts are there only for the writer.
create function public.casual_story_list(p_who text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'who', x.who, 'text', x.body, 'file', x.file, 'to', x.seen_by, 'at', floor(extract(epoch from x.created_at)),
    'seen', v.who is not null, 'heart', coalesce(v.heart, false))
    || case when x.who = p_who then (select jsonb_build_object('views', count(*), 'hearts', count(*) filter (where w.heart)) from public.casual_story_views w where w.story_id = x.id) else '{}'::jsonb end
    order by x.id), '[]'::jsonb)
  from (select s.* from public.casual_stories s where public.casual_story_open(s, p_who) order by s.id desc limit 300) x
  left join public.casual_story_views v on v.story_id = x.id and v.who = p_who;
$$;

-- Looking counts once. p_heart: null leaves the heart as it is. Your own does not count. False when they may not see it.
create function public.casual_story_look(p_who text, p_id bigint, p_heart boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.casual_story_views (story_id, who, heart)
  select s.id, p_who, coalesce(p_heart, false) from public.casual_stories s where s.id = p_id and s.who <> p_who and public.casual_story_open(s, p_who)
  on conflict (story_id, who) do update set heart = coalesce(p_heart, public.casual_story_views.heart);
  return found;
end $$;

create function public.casual_story_viewers(p_who text, p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('who', v.who, 'heart', v.heart) order by v.heart desc, v.at desc), '[]'::jsonb)
  from (select v.* from public.casual_story_views v join public.casual_stories s on s.id = v.story_id where s.id = p_id and s.who = p_who and public.casual_story_open(s, p_who) order by v.heart desc, v.at desc limit 500) v;
$$;

create function public.casual_story_report(p_who text, p_id bigint, p_reason text) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.casual_story_reports (story_id, reason)
  select s.id, p_reason from public.casual_stories s where s.id = p_id and public.casual_story_open(s, p_who)
  on conflict (story_id, reason) do update set times = least(public.casual_story_reports.times + 1, 1000000), last_at = now(), handled_at = null;
  return found;
end $$;

revoke all on function public.casual_story_open(public.casual_stories, text), public.casual_story_write(text, text, text, text, bigint), public.casual_story_list(text), public.casual_story_look(text, bigint, boolean), public.casual_story_viewers(text, bigint), public.casual_story_report(text, bigint, text) from public, anon, authenticated;
grant execute on function public.casual_story_open(public.casual_stories, text), public.casual_story_write(text, text, text, text, bigint), public.casual_story_list(text), public.casual_story_look(text, bigint, boolean), public.casual_story_viewers(text, bigint), public.casual_story_report(text, bigint, text) to service_role;
