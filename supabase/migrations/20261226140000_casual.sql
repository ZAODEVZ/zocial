-- Casual mode: free posts kept here and not on Base. The writer can delete them, and picks who sees them.
-- Only the server can read these tables. What each person may see is decided in casual_feed.

create table public.casual_devices (
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  device text not null check (length(device) = 87),        -- the device's public key, never a private one
  until_ms bigint not null,
  signature text not null check (length(signature) <= 10002),
  off_at timestamptz,
  primary key (who, device)
);
create table public.casual_posts (
  id bigint generated always as identity primary key,
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  body text not null check (length(body) between 1 and 1000),
  seen_by text not null check (seen_by in ('everyone', 'friends', 'me', 'channel')),
  channel text check (channel ~ '^[a-z0-9]{2,24}$'),
  at_ms bigint not null,
  created_at timestamptz not null default now(),
  check ((seen_by = 'channel') = (channel is not null)),
  unique (who, at_ms)                                      -- the same request sent twice posts once
);
create index casual_by_channel on public.casual_posts (channel, id desc) where channel is not null;
create index casual_by_person on public.casual_posts (who, id desc);
-- Each person's own list. Being on it lets that friend read the owner's posts for friends, not the other way round.
create table public.casual_friends (
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  friend text not null check (friend ~ '^0x[0-9a-f]{40}$' and friend <> who),
  on_list boolean not null,
  at_ms bigint not null,
  primary key (who, friend)
);
-- When each person wrote, for the hourly limit only. Deleting a post does not take it out. Rows go after an hour.
create table public.casual_writes (who text not null, at timestamptz not null default now());
create index casual_writes_by_person on public.casual_writes (who, at);

alter table public.casual_writes enable row level security;
alter table public.casual_devices enable row level security;
alter table public.casual_posts enable row level security;
alter table public.casual_friends enable row level security;
revoke all on public.casual_writes, public.casual_devices, public.casual_posts, public.casual_friends from public, anon, authenticated;
grant select, insert, update, delete on public.casual_writes, public.casual_devices, public.casual_posts, public.casual_friends to service_role;

create function public.casual_open(p_who text, p_device text, p_until bigint, p_signature text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.casual_devices where who = p_who and device = p_device and off_at is not null) then return false; end if;
  insert into public.casual_devices (who, device, until_ms, signature) values (p_who, p_device, p_until, p_signature)
  on conflict (who, device) do update set until_ms = excluded.until_ms, signature = excluded.signature where excluded.until_ms > public.casual_devices.until_ms;
  return true;
end $$;

-- 0: already posted. -1: too many in the last hour.
create function public.casual_write(p_who text, p_body text, p_seen_by text, p_channel text, p_at bigint) returns bigint
language plpgsql set search_path = '' as $$
declare n bigint;
begin
  perform pg_advisory_xact_lock(hashtext('casual' || p_who));
  delete from public.casual_writes where ctid = any (array(select ctid from public.casual_writes where at <= now() - interval '1 hour' for update skip locked)); -- never waits for another writer
  if (select count(*) from public.casual_writes where who = p_who) >= 60 then return -1; end if;
  insert into public.casual_posts (who, body, seen_by, channel, at_ms) values (p_who, p_body, p_seen_by, p_channel, p_at)
  on conflict (who, at_ms) do nothing returning id into n;
  if n is not null then insert into public.casual_writes (who) values (p_who); end if;
  return coalesce(n, 0);
end $$;

create function public.casual_friend(p_who text, p_friend text, p_on boolean, p_at bigint) returns text
language plpgsql set search_path = '' as $$
begin
  if p_on and (select count(*) from public.casual_friends where who = p_who and on_list) >= 1000 then return 'full'; end if;
  insert into public.casual_friends (who, friend, on_list, at_ms) values (p_who, p_friend, p_on, p_at)
  on conflict (who, friend) do update set on_list = excluded.on_list, at_ms = excluded.at_ms where excluded.at_ms > public.casual_friends.at_ms;
  return 'ok';
end $$;

-- p_who is the reader, null for somebody without a wallet. Posts in a channel show there, on their writer's page, and to their writer.
create function public.casual_feed(p_who text, p_before bigint, p_channel text, p_author text, p_limit integer) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'who', who, 'text', body, 'to', seen_by, 'channel', channel, 'at', floor(extract(epoch from created_at))) order by id desc), '[]'::jsonb) from (
    select p.* from public.casual_posts p
    where (p_before is null or p.id < p_before) and (p_author is null or p.who = p_author)
      and (p.channel = p_channel or (p_channel is null and (p.channel is null or p_author is not null or p.who = p_who)))
      and (p.seen_by in ('everyone', 'channel') or p.who = p_who
        or (p.seen_by = 'friends' and exists (select 1 from public.casual_friends f where f.who = p.who and f.friend = p_who and f.on_list)))
    order by p.id desc limit least(p_limit, 50)) x;
$$;

revoke all on function public.casual_open(text, text, bigint, text), public.casual_write(text, text, text, text, bigint), public.casual_friend(text, text, boolean, bigint), public.casual_feed(text, bigint, text, text, integer) from public, anon, authenticated;
grant execute on function public.casual_open(text, text, bigint, text), public.casual_write(text, text, text, text, bigint), public.casual_friend(text, text, boolean, bigint), public.casual_feed(text, bigint, text, text, integer) to service_role;
