-- Task 003-3: 마감 불변성 가드 트리거
--
-- RLS는 service role을 막지 못하므로, 마감(closed) 주차의 불변성은 트리거로 보장한다.
-- 모든 트리거 함수: security invoker, set search_path = ''. 오류 메시지는 코드성 문구만 사용(개인정보 없음).
--
-- [마감 취소 절차 - Task 019 참고]
--  * 마감 취소(closed -> draft)는 반드시 "사용자 JWT 클라이언트"(admin 로그인 세션)로 수행해야 한다.
--    public.app_role()이 JWT app_metadata.role 을 읽으므로, service role(JWT 사용자 클레임 없음 -> NULL)로
--    수행하면 admin 판별이 통과하지 못해 거부된다.
--  * 마감 취소와 shifts 되돌림(calculated -> hours_entered)은 "같은 트랜잭션"에서 아래 순서로 수행한다.
--      1) payroll_weeks: status='draft', reopened_by, reopen_reason 설정 (closed_by/closed_at 는 이력 보존을 위해 유지)
--      2) shifts: calculated -> hours_entered 되돌림 / 시간 수정
--    closed 주차의 shifts 는 시간 필드와 status 변경이 모두 차단되므로, 주차가 draft 로 바뀐 뒤에만 가능하다.
--  * 되돌림/재계산 후 payroll_items 수정도 주차가 draft 가 된 이후에만 가능하다.
--
-- [헬퍼를 private 스키마에 둔 이유]
--  banquet 역할은 payroll_weeks 를 SELECT 할 수 없어(RLS) invoker 권한으로 조회하면 closed 주차가 보이지 않아
--  가드가 우회된다. 그래서 RLS 를 우회하는 조회 전용 헬퍼를 API 에 노출되지 않는 private 스키마에 둔다.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- 주차 상태 조회 (행 잠금: 마감 처리와의 경쟁 방지). 없으면 NULL.
create or replace function private.payroll_week_status(p_week_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select pw.status into v_status
  from public.payroll_weeks pw
  where pw.id = p_week_id
  for share;
  return v_status;
end;
$$;

-- 해당 날짜를 포함하는 closed 주차가 있는지
create or replace function private.is_date_in_closed_week(p_date date)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exists boolean;
begin
  select exists (
    select 1
    from (
      select 1
      from public.payroll_weeks pw
      where pw.status = 'closed'
        and pw.week_start <= p_date
        and p_date <= pw.week_end
      for share
    ) q
  ) into v_exists;
  return v_exists;
end;
$$;

revoke all on function private.payroll_week_status(uuid) from public;
revoke all on function private.is_date_in_closed_week(date) from public;
grant execute on function private.payroll_week_status(uuid) to anon, authenticated, service_role;
grant execute on function private.is_date_in_closed_week(date) to anon, authenticated, service_role;

-- 1) payroll_items: closed 주차 소속 행의 INSERT/UPDATE/DELETE 차단 (OLD/NEW 양쪽 주차 확인)
create or replace function public.guard_payroll_items_closed()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if private.payroll_week_status(old.payroll_week_id) = 'closed' then
      raise exception 'PAYROLL_WEEK_CLOSED';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    if private.payroll_week_status(new.payroll_week_id) = 'closed' then
      raise exception 'PAYROLL_WEEK_CLOSED';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_payroll_items_closed
  before insert or update or delete on public.payroll_items
  for each row execute function public.guard_payroll_items_closed();

-- 2) payroll_weeks 상태 전환 검증
-- 허용: none->draft, draft->closed, closed->draft(admin JWT만), none->none, draft->draft
create or replace function public.guard_payroll_weeks_transition()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('none', 'draft') then
      raise exception 'PAYROLL_WEEK_INVALID_INITIAL_STATUS';
    end if;
    return new;
  end if;

  -- UPDATE
  if old.status = 'closed' then
    if new.status = 'closed' then
      raise exception 'PAYROLL_WEEK_CLOSED';
    elsif new.status = 'draft' then
      -- 마감 취소: 사용자 JWT 의 admin 만 허용 (service role 은 app_role() 이 NULL 이라 거부)
      if public.app_role() is distinct from 'admin' then
        raise exception 'PAYROLL_REOPEN_FORBIDDEN';
      end if;
      if new.reopen_reason is null or btrim(new.reopen_reason) = '' then
        raise exception 'PAYROLL_REOPEN_REASON_REQUIRED';
      end if;
      if new.reopened_by is null then
        raise exception 'PAYROLL_REOPEN_ACTOR_REQUIRED';
      end if;
      -- 이력 보존: 주차 범위와 closed_by/closed_at 는 변경 금지
      if new.week_start is distinct from old.week_start
         or new.week_end is distinct from old.week_end then
        raise exception 'PAYROLL_WEEK_CLOSED';
      end if;
      if new.closed_by is distinct from old.closed_by
         or new.closed_at is distinct from old.closed_at then
        raise exception 'PAYROLL_CLOSE_HISTORY_IMMUTABLE';
      end if;
    else
      raise exception 'PAYROLL_WEEK_INVALID_TRANSITION';
    end if;
  elsif old.status = 'draft' then
    if new.status = 'closed' then
      if new.closed_by is null or new.closed_at is null then
        raise exception 'PAYROLL_CLOSE_ACTOR_REQUIRED';
      end if;
    elsif new.status <> 'draft' then
      raise exception 'PAYROLL_WEEK_INVALID_TRANSITION';
    end if;
  elsif old.status = 'none' then
    if new.status not in ('none', 'draft') then
      raise exception 'PAYROLL_WEEK_INVALID_TRANSITION';
    end if;
  end if;

  return new;
end;
$$;

create trigger guard_payroll_weeks_transition
  before insert or update on public.payroll_weeks
  for each row execute function public.guard_payroll_weeks_transition();

create or replace function public.guard_payroll_weeks_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status = 'closed' then
    raise exception 'PAYROLL_WEEK_CLOSED';
  end if;
  return old;
end;
$$;

create trigger guard_payroll_weeks_delete
  before delete on public.payroll_weeks
  for each row execute function public.guard_payroll_weeks_delete();

-- 3) shifts: 마감 주차 시간 필드/상태 변경 차단 + status 전이 검증
-- 허용 전이: pending->submitted, submitted->hours_entered, hours_entered->calculated,
--           calculated->hours_entered, hours_entered->hours_entered
-- (pending->submitted 는 service role 제출 로직이 수행하므로 JWT 유무와 무관하게 허용)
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

  return new;
end;
$$;

create trigger guard_shifts_update
  before update on public.shifts
  for each row execute function public.guard_shifts_update();

create or replace function public.guard_shifts_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_date_in_closed_week(old.work_date) then
    raise exception 'PAYROLL_WEEK_CLOSED';
  end if;
  return old;
end;
$$;

create trigger guard_shifts_delete
  before delete on public.shifts
  for each row execute function public.guard_shifts_delete();

-- 트리거 함수는 API 로 직접 호출할 수 없게 실행 권한 회수
revoke execute on function
  public.guard_payroll_items_closed(),
  public.guard_payroll_weeks_transition(),
  public.guard_payroll_weeks_delete(),
  public.guard_shifts_update(),
  public.guard_shifts_delete()
from public, anon, authenticated;
