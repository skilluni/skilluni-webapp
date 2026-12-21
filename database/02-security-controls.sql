begin;
set local lock_timeout = '3s';
-- Existing profile creation is transactional via on_auth_user_created.
-- All three student tables already reference auth.users ON DELETE CASCADE.
alter table public.profiles add column if not exists avatar_id text default 'avatar_1';
alter table public.lectures add constraint skilluni_lecture_course unique (id, course_id);
alter table public.lecture_progress add constraint skilluni_progress_lecture
  foreign key (lecture_id, course_id) references public.lectures(id, course_id) on delete cascade;
alter table public.lecture_progress add constraint skilluni_progress_enrollment
  foreign key (user_id, course_id) references public.enrollments(user_id, course_id) on delete cascade;
create index if not exists skilluni_progress_membership on public.lecture_progress(user_id, course_id);
create index if not exists skilluni_progress_lesson on public.lecture_progress(lecture_id, course_id);

-- Server-only session liveness check after Auth verifies the signed access token.
create or replace function public.skilluni_session_active(p_user uuid, p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.sessions s where s.id = p_session and s.user_id = p_user
    and s.aal = 'aal2' and (s.not_after is null or s.not_after > now()));
$$;
revoke all on function public.skilluni_session_active(uuid,uuid) from public, anon, authenticated;
grant execute on function public.skilluni_session_active(uuid,uuid) to service_role;

-- Run as the database owner. Only service_role can call these routines.
create schema if not exists skilluni_private;
revoke all on schema skilluni_private from public, anon, authenticated;
create table if not exists skilluni_private.quotas (
  bucket text primary key,
  hits integer not null check (hits > 0),
  expires_at timestamptz not null
);
alter table skilluni_private.quotas enable row level security;
create index if not exists quota_expiry on skilluni_private.quotas (expires_at);

-- A single upsert supplies the row lock, admission decision and expiry.
-- Denials never extend the window. Return seconds to retry or zero.
create or replace function public.skilluni_consume(p_bucket text, p_limit int, p_seconds int)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz := clock_timestamp();
  counter skilluni_private.quotas;
begin
  if p_bucket is null or length(p_bucket) <> 64 or p_limit is null or p_limit not between 1 and 10000
     or p_seconds is null or p_seconds not between 1 and 86400 then
    raise exception 'Invalid quota';
  end if;
  insert into skilluni_private.quotas as q (bucket, hits, expires_at)
    values (p_bucket, 1, t + make_interval(secs => p_seconds))
  on conflict (bucket) do update set
    hits = case when q.expires_at <= t then 1 else least(q.hits + 1, p_limit + 1) end,
    expires_at = case when q.expires_at <= t then excluded.expires_at else q.expires_at end
  returning * into counter;

  if random() < 0.02 then
    delete from skilluni_private.quotas where bucket in (
      select bucket from skilluni_private.quotas where expires_at <= t
      order by expires_at limit 200 for update skip locked
    );
  end if;
  if counter.hits > p_limit then
    -- A contender may have started earlier than the transaction which won
    -- the insert. Measure after the row lock, never before it.
    return least(p_seconds, greatest(1, ceil(extract(epoch from counter.expires_at - clock_timestamp()))::integer));
  end if;
  return 0;
end;
$$;
revoke all on function public.skilluni_consume(text,int,int) from public, anon, authenticated;
grant execute on function public.skilluni_consume(text,int,int) to service_role;
commit;
