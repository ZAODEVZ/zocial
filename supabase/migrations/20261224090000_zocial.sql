-- Zocial's database. The posts themselves live on Base. This only keeps what cannot go there:
-- photo files, a list of what this app hides, and reports. No names, emails, IP addresses or keys.

create table public.photos (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'), -- sha256 of the file, the same fingerprint the post has on Base
  post_id bigint not null check (post_id > 0),           -- the post it was first sent for
  bytes integer not null check (bytes between 1 and 600000),
  created_at timestamptz not null default now(),
  taken_down_at timestamptz                              -- set when we take a photo down, it can then never be sent again
);

create table public.hidden (
  kind text not null check (kind in ('post', 'person')),
  value text not null check ((kind = 'post' and value ~ '^[1-9][0-9]{0,14}$') or (kind = 'person' and value ~ '^0x[0-9a-f]{40}$')),
  note text,
  created_at timestamptz not null default now(),
  primary key (kind, value)
);

create table public.reports (
  post_id bigint not null check (post_id > 0),
  reason text not null check (reason in ('illegal', 'private', 'hate', 'spam', 'stolen')),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  handled_at timestamptz,
  primary key (post_id, reason)
);

-- Nobody reads or writes these from a browser. Only our function does, with the server role.
alter table public.photos enable row level security;
alter table public.hidden enable row level security;
alter table public.reports enable row level security;
revoke all on public.photos, public.hidden, public.reports from public, anon, authenticated;
grant select, insert, update, delete on public.photos, public.hidden, public.reports to service_role;

-- One row per post and reason, however many times it is sent, so reports cannot fill the database.
create function public.report_post(p_post bigint, p_reason text) returns void
language sql set search_path = '' as $$
  insert into public.reports (post_id, reason) values (p_post, p_reason)
  on conflict (post_id, reason) do update set times = least(public.reports.times + 1, 1000000), last_at = now();
$$;
revoke all on function public.report_post(bigint, text) from public, anon, authenticated;
grant execute on function public.report_post(bigint, text) to service_role;

-- Anyone can look at a photo by its fingerprint. Only our function can add one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 600000, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
