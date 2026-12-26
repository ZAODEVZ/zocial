-- Report on casual posts. Only the post and the reason are kept, never who sent it. When the post is deleted its reports go too.
-- To take a casual post down: delete from public.casual_posts where id = ...
create table public.casual_reports (
  post_id bigint not null references public.casual_posts (id) on delete cascade,
  reason text not null check (reason in ('illegal', 'private', 'hate', 'spam', 'stolen')),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  handled_at timestamptz,
  primary key (post_id, reason)
);
alter table public.casual_reports enable row level security;
revoke all on public.casual_reports from public, anon, authenticated;
grant select, insert, update, delete on public.casual_reports to service_role;

-- p_who is null for somebody without a wallet. False when there is no such post, or this person may not see it: both sound the same.
create function public.casual_report(p_who text, p_id bigint, p_reason text) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.casual_reports (post_id, reason)
  select p.id, p_reason from public.casual_posts p where p.id = p_id and (p.seen_by in ('everyone', 'channel')
    or (p.seen_by = 'friends' and exists (select 1 from public.casual_friends f where f.who = p.who and f.friend = p_who and f.on_list)))
  on conflict (post_id, reason) do update set times = least(public.casual_reports.times + 1, 1000000), last_at = now(), handled_at = null;
  return found;
end $$;
revoke all on function public.casual_report(text, bigint, text) from public, anon, authenticated;
grant execute on function public.casual_report(text, bigint, text) to service_role;
