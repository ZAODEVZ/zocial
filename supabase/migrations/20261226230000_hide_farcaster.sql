-- The home feed also shows Farcaster people and posts. This lets us hide those: a person as fid:123, a post as 123:0x and 40 letters.
alter table public.hidden drop constraint hidden_check;
alter table public.hidden add constraint hidden_check check (
  (kind = 'post' and (value ~ '^[1-9][0-9]{0,14}$' or value ~ '^[1-9][0-9]{0,11}:0x[0-9a-f]{40}$'))
  or (kind = 'person' and (value ~ '^0x[0-9a-f]{40}$' or value ~ '^fid:[1-9][0-9]{0,11}$')));
