-- Task 015: 근무시간 입력
--
-- 1) closed_week_ranges: 연회 역할은 payroll_weeks 를 조회할 수 없으므로, 화면의 읽기 전용 표시를 위해
--    마감 주차의 기간만 돌려준다. 연회/ADMIN 이 아니면 빈 결과.
-- 2) guard_shifts_update: RLS 는 연회/ADMIN 의 REST 직접 UPDATE 를 허용하므로 근무시간 규칙을 DB 에서도 보장한다.
--    추가한 오류 코드: EVENT_NOT_CLOSED(U-08), SHIFT_HOURS_INVALID
--    시간이 바뀌지 않는 상태 변경(Task 019 의 calculated -> hours_entered 되돌림)은 행사 상태를 보지 않는다.
--    그 밖의 규칙은 20260101000300, 20260101001400 과 같다. 실행 권한은 create or replace 에서 유지된다.
-- 3) save_shift_hours: 여러 근무 건을 한 트랜잭션으로 저장한다. security invoker 라 RLS 와 트리거가 적용된다.
--    오류 코드: SHIFT_FORBIDDEN(42501), SHIFT_ROWS_INVALID, SHIFT_CHANGED

create function public.closed_week_ranges(p_from date, p_to date)
returns table (week_start date, week_end date)
language sql
stable
security definer
set search_path = ''
as $$
  select pw.week_start, pw.week_end
  from public.payroll_weeks pw
  where (select public.has_role('admin', 'banquet'))
    and pw.status = 'closed'
    and pw.week_start <= p_to
    and pw.week_end >= p_from
  order by pw.week_start
$$;

revoke execute on function public.closed_week_ranges(date, date) from public, anon;
grant execute on function public.closed_week_ranges(date, date) to authenticated;

create or replace function public.guard_shifts_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_closed boolean;
  v_hours_changed boolean;
  v_event_status text;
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

  v_hours_changed := new.actual_start is distinct from old.actual_start
                     or new.actual_end is distinct from old.actual_end
                     or new.break_minutes is distinct from old.break_minutes;

  if v_hours_changed then
    if new.status <> 'hours_entered' then
      raise exception 'SHIFT_INVALID_STATUS_TRANSITION';
    end if;

    -- 행 잠금: 저장 중 재오픈과의 경쟁 방지
    select e.status into v_event_status
    from public.events e
    where e.id = new.event_id
    for share;
    if v_event_status is distinct from 'closed' then
      raise exception 'EVENT_NOT_CLOSED';
    end if;
  end if;

  if v_hours_changed or (old.status = 'submitted' and new.status = 'hours_entered') then
    if new.actual_start is null or new.actual_end is null or new.break_minutes is null
       or new.actual_end <= new.actual_start
       or new.break_minutes < 0
       or new.break_minutes * interval '1 minute' >= new.actual_end - new.actual_start then
      raise exception 'SHIFT_HOURS_INVALID';
    end if;
  end if;

  -- 입력자는 로그인 사용자로 강제한다. 계정 삭제에 따른 NULL 처리(FK on delete set null)는
  -- 테이블 소유자 권한으로 실행되므로 건드리지 않는다.
  if (select auth.uid()) is not null
     and (v_hours_changed
          or (new.hours_entered_by is distinct from old.hours_entered_by
              and current_user in ('anon', 'authenticated'))) then
    new.hours_entered_by := (select auth.uid());
  end if;

  return new;
end;
$$;

-- p_rows: [{shift_id, updated_at, actual_start, actual_end, break_minutes}]
-- updated_at 은 화면에서 본 값이다. 하나라도 다르면 전체를 되돌린다. 반환값은 실제로 바뀐 건수.
create function public.save_shift_hours(p_rows jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
  v_shift public.shifts%rowtype;
  v_saved integer := 0;
begin
  if not coalesce(public.has_role('admin', 'banquet'), false) then
    raise exception 'SHIFT_FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows) not between 1 and 200 then
    raise exception 'SHIFT_ROWS_INVALID';
  end if;

  -- 잠금 순서는 제출 함수들과 같다(events, shifts).
  perform 1
  from public.events e
  where e.id in (
    select s.event_id
    from public.shifts s
    join jsonb_to_recordset(p_rows) as x(shift_id uuid) on x.shift_id = s.id
  )
  order by e.id
  for share;

  for r in
    select *
    from jsonb_to_recordset(p_rows) as x(
      shift_id uuid,
      updated_at timestamptz,
      actual_start timestamptz,
      actual_end timestamptz,
      break_minutes integer
    )
    order by x.shift_id
  loop
    select * into v_shift
    from public.shifts s
    where s.id = r.shift_id
    for update;
    if not found or v_shift.updated_at is distinct from r.updated_at then
      raise exception 'SHIFT_CHANGED';
    end if;

    -- 값이 같은 건은 건너뛴다(급여 반영 상태를 불필요하게 되돌리지 않는다).
    if v_shift.status in ('hours_entered', 'calculated')
       and v_shift.actual_start is not distinct from r.actual_start
       and v_shift.actual_end is not distinct from r.actual_end
       and v_shift.break_minutes is not distinct from r.break_minutes then
      continue;
    end if;

    update public.shifts
    set actual_start = r.actual_start,
        actual_end = r.actual_end,
        break_minutes = r.break_minutes,
        status = 'hours_entered',
        hours_entered_by = (select auth.uid())
    where id = r.shift_id;
    v_saved := v_saved + 1;
  end loop;

  return v_saved;
end;
$$;

revoke execute on function public.save_shift_hours(jsonb) from public, anon;
grant execute on function public.save_shift_hours(jsonb) to authenticated;
