-- Task 010-1: 근로자 제출 횟수 제한과 만료 pending 폐기
--
-- 둘 다 서버(service role) 전용. 함수는 PostgREST rpc 로 호출해야 하므로 public 에 두고 실행 권한을 회수한다.
-- 1) submit_rate_limits: 고정 윈도 카운터. key 는 서버가 만든 해시이며 IP 원문을 넣지 않는다.
-- 2) purge_pending_shifts: 서명을 마치지 않은 근무 건과 동의 기록, 남는 근무 건이 없는 근로자를 삭제한다.
--    서명 이미지(Storage)는 SQL 로 지울 수 없으므로 호출 전에 서버가 삭제한다.

create table public.submit_rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1 check (hits > 0),
  primary key (key, window_start)
);

-- 정책 없음: service role 만 접근한다.
alter table public.submit_rate_limits enable row level security;
revoke all on table public.submit_rate_limits from anon, authenticated;

-- 이번 호출까지 포함한 횟수가 p_limit 이하이면 true. 거부된 호출도 횟수에 포함한다.
create function public.hit_submit_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_hits integer;
begin
  if coalesce(p_key, '') = ''
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 86400 then
    raise exception 'RATE_LIMIT_INVALID_ARGUMENT';
  end if;

  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  delete from public.submit_rate_limits where window_start < now() - interval '2 days';

  insert into public.submit_rate_limits as r (key, window_start)
  values (p_key, v_window)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;

  return v_hits <= p_limit;
end;
$$;

-- p_shift_ids 중 조건을 여전히 만족하는 행만 삭제하고 삭제한 근무 건 수를 돌려준다.
-- 계약서가 있거나 마감 주차에 속한 건은 건너뛴다(전체가 롤백되지 않게).
create function public.purge_pending_shifts(
  p_shift_ids uuid[],
  p_cutoff timestamptz
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_shift_ids uuid[];
  v_worker_ids uuid[];
begin
  if p_cutoff is null then
    raise exception 'PURGE_CUTOFF_REQUIRED';
  end if;

  select array_agg(t.id), array_agg(t.worker_id)
  into v_shift_ids, v_worker_ids
  from (
    select s.id, s.worker_id
    from public.shifts s
    where s.id = any (p_shift_ids)
      and s.status = 'pending'
      and s.created_at < p_cutoff
      and not exists (select 1 from public.contracts c where c.shift_id = s.id)
      and not private.is_date_in_closed_week(s.work_date)
    for update of s skip locked
  ) t;

  if v_shift_ids is null then
    return 0;
  end if;

  delete from public.consents where shift_id = any (v_shift_ids);
  delete from public.shifts where id = any (v_shift_ids);

  delete from public.workers w
  where w.id = any (v_worker_ids)
    and not exists (select 1 from public.shifts s where s.worker_id = w.id)
    and not exists (select 1 from public.payroll_items pi where pi.worker_id = w.id);

  return cardinality(v_shift_ids);
end;
$$;

-- Supabase 기본 권한이 anon/authenticated 에 EXECUTE 를 주므로 명시적으로 회수한다.
revoke execute on function public.hit_submit_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.purge_pending_shifts(uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.hit_submit_rate_limit(text, integer, integer) to service_role;
grant execute on function public.purge_pending_shifts(uuid[], timestamptz) to service_role;
