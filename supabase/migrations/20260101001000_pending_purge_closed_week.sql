-- Task 010-3 후속: 마감 주차의 pending 근무 건 폐기 허용
--
-- pending 건(서명 미완료)은 급여 계산에 들어가지 않으므로 지워도 마감 결과가 바뀌지 않는다.
-- 막아 두면 서명하지 않은 사람의 개인정보가 계속 남는다.
-- pending 이 아닌 건의 삭제 차단은 그대로다. 마감 주차의 status 변경은 guard_shifts_update 가 막으므로
-- 제출된 건을 pending 으로 되돌려 지울 수 없다.

create or replace function public.guard_shifts_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status <> 'pending' and private.is_date_in_closed_week(old.work_date) then
    raise exception 'PAYROLL_WEEK_CLOSED';
  end if;
  return old;
end;
$$;

-- 마감 주차 제외 조건만 제거한다. 실행 권한은 create or replace 에서 유지된다.
create or replace function public.purge_pending_shifts(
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
