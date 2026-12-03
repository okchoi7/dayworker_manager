-- Task 007-1: 코드 관리
--
-- 1) 시급/요율은 이력 방식. 마지막 마감 주차 종료일 이하의 날짜로는 등록/삭제/변경 불가.
--    가장 이른 행(기준 행)은 삭제할 수 없고, 그보다 앞선 날짜로도 등록할 수 없다.
-- 2) 공휴일은 마감 주차에 속한 날짜를 등록/변경/삭제할 수 없다.
-- 3) 은행은 삭제 대신 비활성화하며 코드는 바꾸지 않는다. 설정값은 수정만 한다.
-- 4) 다섯 테이블의 변경은 같은 트랜잭션에서 audit_logs(code.change)에 기록한다.
--    오류 메시지는 코드 문구만 사용:
--    RATE_IN_CLOSED_PERIOD, RATE_BEFORE_BASE, BASE_RATE_REQUIRED, PAYROLL_WEEK_CLOSED, BANK_CODE_IMMUTABLE

-- 마지막 마감 주차의 종료일. 없으면 NULL.
-- admin 이 아닌 호출 경로에서도 가드가 우회되지 않도록 private + security definer.
create function private.last_closed_date()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select max(pw.week_end) from public.payroll_weeks pw where pw.status = 'closed'
$$;

revoke all on function private.last_closed_date() from public;
grant execute on function private.last_closed_date() to anon, authenticated, service_role;

-- 시급 / 고용보험 요율
create function public.guard_rate_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_closed date;
  v_has_earlier boolean;
  v_has_any boolean;
begin
  if tg_op = 'INSERT' and (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;

  -- 작성자 계정 삭제(created_by -> NULL)처럼 값이 그대로인 UPDATE 는 통과
  if tg_op = 'UPDATE'
     and to_jsonb(new) - array['created_by', 'updated_at']
         = to_jsonb(old) - array['created_by', 'updated_at'] then
    return new;
  end if;

  v_closed := private.last_closed_date();
  if v_closed is not null then
    if tg_op in ('UPDATE', 'DELETE') then
      if old.effective_from <= v_closed then
        raise exception 'RATE_IN_CLOSED_PERIOD';
      end if;
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      if new.effective_from <= v_closed then
        raise exception 'RATE_IN_CLOSED_PERIOD';
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' then
    execute format(
      'select exists (select 1 from public.%1$I), exists (select 1 from public.%1$I where effective_from <= $1)',
      tg_table_name)
      into v_has_any, v_has_earlier using new.effective_from;
    if v_has_any and not v_has_earlier then
      raise exception 'RATE_BEFORE_BASE';
    end if;
    return new;
  end if;

  execute format('select exists (select 1 from public.%I where effective_from < $1)', tg_table_name)
    into v_has_earlier using old.effective_from;

  if tg_op = 'DELETE' then
    if not v_has_earlier then
      raise exception 'BASE_RATE_REQUIRED';
    end if;
    return old;
  end if;

  -- UPDATE: 기준 행의 적용일은 옮길 수 없다
  if not v_has_earlier and new.effective_from is distinct from old.effective_from then
    raise exception 'BASE_RATE_REQUIRED';
  end if;
  return new;
end;
$$;

create trigger guard_rate_history
  before insert or update or delete on public.wage_rates
  for each row execute function public.guard_rate_history();
create trigger guard_rate_history
  before insert or update or delete on public.insurance_rates
  for each row execute function public.guard_rate_history();

-- 법정공휴일
create function public.guard_holidays_closed()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if private.is_date_in_closed_week(old.holiday_date) then
      raise exception 'PAYROLL_WEEK_CLOSED';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    if private.is_date_in_closed_week(new.holiday_date) then
      raise exception 'PAYROLL_WEEK_CLOSED';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger guard_holidays_closed
  before insert or update or delete on public.public_holidays
  for each row execute function public.guard_holidays_closed();

-- 은행 코드 불변
create function public.guard_bank_code()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.code is distinct from old.code then
    raise exception 'BANK_CODE_IMMUTABLE';
  end if;
  return new;
end;
$$;

create trigger guard_bank_code
  before update on public.banks
  for each row execute function public.guard_bank_code();

-- 감사 로그. authenticated 는 audit_logs INSERT 권한이 없으므로 security definer.
create function private.audit_code_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ignored constant text[] := array['id', 'created_at', 'updated_at', 'created_by'];
  v_old jsonb;
  v_new jsonb;
  v_id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old) - v_ignored;
    v_id := old.id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new) - v_ignored;
    v_id := new.id;
  end if;

  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  insert into public.audit_logs (actor_id, action, target_table, target_id, meta)
  values ((select auth.uid()), 'code.change', tg_table_name, v_id,
          jsonb_strip_nulls(jsonb_build_object('op', lower(tg_op), 'old', v_old, 'new', v_new)));
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'wage_rates','insurance_rates','banks','public_holidays','app_settings'
  ] loop
    execute format(
      'create trigger audit_code_change after insert or update or delete on public.%I for each row execute function private.audit_code_change()', t);
  end loop;
end $$;

-- 트리거 함수는 직접 호출할 수 없게 실행 권한 회수
revoke execute on function
  public.guard_rate_history(),
  public.guard_holidays_closed(),
  public.guard_bank_code(),
  private.audit_code_change()
from public, anon, authenticated;

-- 불필요한 쓰기 권한 회수
revoke update on table public.wage_rates, public.insurance_rates from authenticated;
revoke delete on table public.banks from authenticated;
revoke insert, delete on table public.app_settings from authenticated;
