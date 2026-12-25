-- Likes that do not open the wallet each time. Each row keeps the signature that proves it, so anyone we show it to can check it.

create table public.allowed (
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  device text not null check (length(device) = 87),        -- the device's public key, never a private one
  person text not null check (person = 'everyone' or person ~ '^0x[0-9a-f]{40}$'),
  until_ms bigint not null,
  signature text not null check (length(signature) <= 10002),
  created_at timestamptz not null default now(),
  off_at timestamptz,                                      -- set when turned off, that device can then never be allowed again
  primary key (who, device, person)
);
create table public.likes (
  post_id bigint not null check (post_id > 0),
  who text not null check (who ~ '^0x[0-9a-f]{40}$'),
  kind smallint not null check (kind between 0 and 6),     -- 0 is a like that was taken back
  at_ms bigint not null,
  device text not null check (length(device) = 87),
  signature text not null check (length(signature) = 86),
  saved_at timestamptz not null default now(),
  primary key (post_id, who)
);
create index likes_by_wallet on public.likes (who, saved_at);

alter table public.allowed enable row level security;
alter table public.likes enable row level security;
revoke all on public.allowed, public.likes from public, anon, authenticated;
grant select, insert, update, delete on public.allowed, public.likes to service_role;

create function public.allow_likes(p_who text, p_person text, p_device text, p_until bigint, p_signature text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.allowed where who = p_who and device = p_device and off_at is not null) then return false; end if;
  insert into public.allowed (who, device, person, until_ms, signature) values (p_who, p_device, p_person, p_until, p_signature)
  on conflict (who, device, person) do update set until_ms = excluded.until_ms, signature = excluded.signature
    where excluded.until_ms > public.allowed.until_ms;
  return true;
end $$;

create function public.stop_likes(p_who text, p_device text) returns void
language sql set search_path = '' as $$
  update public.allowed set off_at = now() where who = p_who and device = p_device and off_at is null;
$$;

-- One like per wallet per post, the newest wins. An older one sent again changes nothing.
create function public.like_post(p_post bigint, p_who text, p_kind integer, p_at bigint, p_device text, p_signature text) returns text
language plpgsql set search_path = '' as $$
declare n integer;
begin
  if (select count(*) from public.likes where who = p_who and saved_at > now() - interval '1 hour') >= 300 then return 'slow'; end if;
  insert into public.likes (post_id, who, kind, at_ms, device, signature) values (p_post, p_who, p_kind, p_at, p_device, p_signature)
  on conflict (post_id, who) do update set kind = excluded.kind, at_ms = excluded.at_ms, device = excluded.device, signature = excluded.signature, saved_at = now()
    where excluded.at_ms > public.likes.at_ms;
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'old' end;
end $$;

-- {"12": {"n": [3,0,0,0,0,1], "mine": 1}}, only for posts that have any.
create function public.like_counts(p_posts bigint[], p_who text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(post_id, jsonb_build_object('n', n, 'mine', mine)), '{}'::jsonb) from (
    select post_id, array[count(*) filter (where kind = 1), count(*) filter (where kind = 2), count(*) filter (where kind = 3),
      count(*) filter (where kind = 4), count(*) filter (where kind = 5), count(*) filter (where kind = 6)] as n,
      coalesce(max(kind) filter (where who = p_who), 0) as mine
    from public.likes where post_id = any(p_posts) and kind > 0 group by post_id) x;
$$;

revoke all on function public.allow_likes(text, text, text, bigint, text), public.stop_likes(text, text), public.like_post(bigint, text, integer, bigint, text, text), public.like_counts(bigint[], text) from public, anon, authenticated;
grant execute on function public.allow_likes(text, text, text, bigint, text), public.stop_likes(text, text), public.like_post(bigint, text, integer, bigint, text, text), public.like_counts(bigint[], text) to service_role;
