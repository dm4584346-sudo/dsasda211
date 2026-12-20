-- Wave mobile 5.0.0. Run in Supabase SQL Editor as project owner.
-- Existing tables are read only. No service key belongs in the application.
begin;
create schema if not exists wave_mobile_private;
revoke all on schema wave_mobile_private from public, anon, authenticated;
create table if not exists wave_mobile_private.listens_2027 (
  uid uuid not null references auth.users(id) on delete cascade,
  device uuid not null, day integer not null check(day between 101 and 1209 and day%100 between 1 and 31 and day/100 between 1 and 12),
  song text not null check(length(song) between 1 and 600),
  title text not null check(length(title)<=240), artist text not null check(length(artist)<=240),
  names jsonb not null check(jsonb_typeof(names)='array' and jsonb_array_length(names)<=12 and pg_column_size(names)<7000),
  ms bigint not null check(ms between 0 and 90000000), plays integer not null check(plays between 0 and 18000),
  primary key(uid,device,day,song)
);
create table if not exists wave_mobile_private.reviews (
  uid uuid not null references auth.users(id) on delete cascade,
  target text not null check(target ~ '^(track|album):[a-zA-Z0-9:_-]{1,160}$'),
  song text not null check(song ~ '^[a-zA-Z0-9:_-]{1,160}$'),
  stars integer not null check(stars between 1 and 5),
  body text not null check(length(body)<=600),
  moment numeric check(moment between 0 and 86400),
  quote text not null check(length(quote)<=180 and (quote='' or moment is not null)),
  updated timestamptz not null default now(), primary key(uid,target)
);
create index if not exists wave_mobile_reviews_recent on wave_mobile_private.reviews(target,updated desc);
alter table wave_mobile_private.listens_2027 enable row level security;
alter table wave_mobile_private.reviews enable row level security;
revoke all on wave_mobile_private.listens_2027, wave_mobile_private.reviews from public,anon,authenticated;

create or replace function public.wave_year_2027(account uuid,payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  dev uuid := (payload->>'device')::uuid;
  items jsonb := coalesce(payload->'items','[]'::jsonb);
  result jsonb;
begin
  if who is null or who is distinct from account or dev is null then raise exception 'account mismatch'; end if;
  if pg_column_size(payload)>260000 or jsonb_array_length(items)>40 then raise exception 'batch too large'; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text,2027));
  if payload->>'action'='erase' then
    delete from wave_mobile_private.listens_2027 where uid=who and device=dev;
    return jsonb_build_object('ok',true);
  elsif payload->>'action'='push' then
    insert into wave_mobile_private.listens_2027 as old(uid,device,day,song,title,artist,names,ms,plays)
    select who,dev,x.day,x.key,x.title,x.artist,x.names,x.ms,x.plays
    from jsonb_to_recordset(items) as x(day integer,key text,title text,artist text,names jsonb,ms bigint,plays integer)
    on conflict(uid,device,day,song) do update
      set ms=greatest(old.ms,excluded.ms),plays=greatest(old.plays,excluded.plays)
      where old.ms<excluded.ms or old.plays<excluded.plays;
    return jsonb_build_object('ok',true);
  elsif payload->>'action'='pull' then
    -- Cursor order is stable, and the calling device always reads its own data locally.
    select coalesce(jsonb_agg(to_jsonb(r) order by r.device,r.day,r.key),'[]'::jsonb) into result from (
      select device,day,song as key,title,artist,names,ms,plays from wave_mobile_private.listens_2027
      where uid=who and device<>dev and (payload->'cursor' is null or
      (device,day,song)>((payload#>>'{cursor,device}')::uuid,(payload#>>'{cursor,day}')::integer,payload#>>'{cursor,key}'))
      order by device,day,song limit 100
    ) r;
    return jsonb_build_object('ok',true,'items',result);
  end if;
  raise exception 'invalid action';
end $$;

create or replace function public.wave_music_reviews(account uuid,payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  subject text := payload->>'target';
  result jsonb;
begin
  if who is null or who is distinct from account or subject is null or length(subject)>166 then raise exception 'account or subject mismatch'; end if;
  if payload->>'action'='save' then
    insert into wave_mobile_private.reviews(uid,target,song,stars,body,moment,quote)
    values(who,subject,payload->>'song',(payload->>'stars')::integer,trim(payload->>'body'),(payload->>'moment')::numeric,payload->>'quote')
    on conflict(uid,target) do update set song=excluded.song,stars=excluded.stars,body=excluded.body,
       moment=excluded.moment,quote=excluded.quote,updated=now();
  elsif payload->>'action'='delete' then
    delete from wave_mobile_private.reviews where uid=who and target=subject;
  elsif payload->>'action' is distinct from 'list' then raise exception 'invalid action'; end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.mine desc,r.updated desc),'[]'::jsonb) into result from (
    select v.uid,v.song,v.stars,v.body,v.moment,v.quote,v.updated,v.uid=who as mine,
      case when p.is_public then coalesce(p.display_name,p.username,'Слушатель') else 'Слушатель' end as author,
      case when p.is_public and p.avatar like 'https://%' and length(p.avatar)<1500 then p.avatar end as avatar
    from wave_mobile_private.reviews v left join public.wave_profiles p on p.id=v.uid
    where v.target=subject order by (v.uid=who) desc,v.updated desc limit 60
  ) r;
  return jsonb_build_object('ok',true,'items',result);
end $$;
revoke all on function public.wave_year_2027(uuid,jsonb), public.wave_music_reviews(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wave_year_2027(uuid,jsonb), public.wave_music_reviews(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
