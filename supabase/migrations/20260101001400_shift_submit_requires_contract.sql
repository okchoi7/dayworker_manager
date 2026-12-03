-- Task 013: 계약 없는 제출 처리 차단
--
-- RLS 는 연회/ADMIN 의 shifts.status UPDATE 를 허용하므로, REST 로 직접 pending -> submitted 로 바꾸면
-- 계약서와 동의 없이 급여 대상이 된다. 계약서가 있는 근무 건만 제출 상태가 될 수 있게 한다.
-- sign_contract 는 계약서를 먼저 저장한 뒤 상태를 바꾼다. 연회/ADMIN 은 contracts 를 조회할 수 있으므로
-- security invoker 로 충분하다. 추가한 오류 코드: SHIFT_CONTRACT_REQUIRED
-- 그 밖의 규칙은 20260101000300_payroll_guards.sql 과 같다. 실행 권한은 create or replace 에서 유지된다.

create or replace function public.guard_shifts_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_closed boolean;
begin
  v_closed := private.is_date_in_closed_week(old.work_date)
              or private.is_date_in_closed_week(new.work_date);

  if v_closed then
    if new.actual_start is distinct from old.actual_start
       or new.actual_end is distinct from old.actual_end
       or new.break_minutes is distinct from old.break_minutes
       or new.hours_entered_by is distinct from old.hours_entered_by
       or new.work_date is distinct from old.work_date
       or new.status is distinct from old.status then
      raise exception 'PAYROLL_WEEK_CLOSED';
    end if;
  end if;

  if not (
    (old.status = 'pending'       and new.status = 'submitted') or
    (old.status = 'submitted'     and new.status = 'hours_entered') or
    (old.status = 'hours_entered' and new.status = 'calculated') or
    (old.status = 'calculated'    and new.status = 'hours_entered') or
    (old.status = 'hours_entered' and new.status = 'hours_entered')
  ) then
    -- 마감 주차의 변경 없는 no-op UPDATE 는 위에서 통과했더라도 전이 규칙으로 판단
    raise exception 'SHIFT_INVALID_STATUS_TRANSITION';
  end if;

  if old.status = 'pending'
     and not exists (select 1 from public.contracts c where c.shift_id = old.id) then
    raise exception 'SHIFT_CONTRACT_REQUIRED';
  end if;

  return new;
end;
$$;
