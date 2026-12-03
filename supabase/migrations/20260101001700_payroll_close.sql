-- Task 019: 급여 주차 마감과 마감 취소
--
-- 1) close_payroll_week / reopen_payroll_week: 주차 상태는 이 두 함수로만 바꾼다. 직접 UPDATE 를 허용하면
--    계산이 끝나지 않은 주차를 마감하거나, 근무 건을 되돌리지 않고 취소할 수 있어 권한을 회수한다.
--    역할은 함수에서 확인하고(security definer), 상태 전환 규칙은 guard_payroll_weeks_transition 이 그대로 보장한다.
--    오류 코드: PAYROLL_FORBIDDEN(42501), PAYROLL_INPUT_INVALID, PAYROLL_NOT_CALCULATED, PAYROLL_WEEK_CLOSED,
--    PAYROLL_SOURCE_CHANGED, PAYROLL_RECALC_REQUIRED, PAYROLL_NOT_CLOSED, PAYROLL_REOPEN_REASON_REQUIRED
-- 2) audit_payroll_week_status: 마감(payroll.close)과 취소(payroll.reopen) 이력은 DB 에서 남긴다.
--    재마감과 재취소가 closed_by, reopen_reason 을 덮어쓰므로 지난 사유는 감사 로그에만 남는다.

-- p_shifts: [{shift_id, updated_at}] 확인한 그 주의 근무 건 전체(pending 제외)
-- p_items : [{item_id, updated_at}] 확인한 그 주의 급여 항목 전체
-- 시급, 요율, 공휴일로 다시 계산한 값과의 비교는 호출 전에 서버가 한다.
create function public.close_payroll_week(
  p_week_start date,
  p_shifts jsonb,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week_id uuid;
  v_week_status text;
  v_stale boolean;
  v_count integer;
  v_headcount integer;
begin
  if not coalesce(public.has_role('admin', 'hr'), false) then
    raise exception 'PAYROLL_FORBIDDEN' using errcode = '42501';
  end if;
  if p_week_start is null
     or extract(isodow from p_week_start) <> 1
     or jsonb_typeof(p_shifts) is distinct from 'array'
     or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'PAYROLL_INPUT_INVALID';
  end if;

  -- 마감 중에 기준값이 바뀌지 않게 한다. 이후의 등록은 마감 기간 가드가 거부한다.
  lock table public.wage_rates, public.insurance_rates, public.public_holidays in share mode;

  select pw.id, pw.status into v_week_id, v_week_status
  from public.payroll_weeks pw
  where pw.week_start = p_week_start
  for update;

  if v_week_status = 'closed' then
    raise exception 'PAYROLL_WEEK_CLOSED';
  elsif v_week_status is distinct from 'draft' then
    raise exception 'PAYROLL_NOT_CALCULATED';
  end if;

  -- 마감 가드는 이미 마감된 주차만 잠그므로, 진행 중인 근무시간 저장과 서명은 근무 건 잠금으로 순서를 정한다.
  -- pending 건도 잠가야 마감하는 동안 서명 완료되지 않는다.
  perform 1
  from public.shifts s
  where s.work_date between p_week_start and p_week_start + 6
  order by s.id
  for update;

  select exists (
    select 1
    from (
      select s.id, s.updated_at
      from public.shifts s
      where s.work_date between p_week_start and p_week_start + 6
        and s.status <> 'pending'
    ) t
    full join jsonb_to_recordset(p_shifts) as x(shift_id uuid, updated_at timestamptz)
      on x.shift_id = t.id
    where t.id is null or x.shift_id is null or x.updated_at is distinct from t.updated_at
  ) into v_stale;
  if v_stale then
    raise exception 'PAYROLL_SOURCE_CHANGED';
  end if;

  select exists (
    select 1
    from (
      select pi.id, pi.updated_at
      from public.payroll_items pi
      where pi.payroll_week_id = v_week_id
    ) t
    full join jsonb_to_recordset(p_items) as x(item_id uuid, updated_at timestamptz)
      on x.item_id = t.id
    where t.id is null or x.item_id is null or x.updated_at is distinct from t.updated_at
  ) into v_stale;
  if v_stale then
    raise exception 'PAYROLL_SOURCE_CHANGED';
  end if;

  select count(*) into v_headcount
  from public.payroll_items pi
  where pi.payroll_week_id = v_week_id;
  if v_headcount = 0 then
    raise exception 'PAYROLL_NOT_CALCULATED';
  end if;

  -- 시간이 입력됐지만 급여에 반영하지 않은 건, 항목이 없는 근무자가 있으면 다시 계산해야 한다.
  select count(*) into v_count
  from public.shifts s
  where s.work_date between p_week_start and p_week_start + 6
    and (
      s.status = 'hours_entered'
      or (
        s.status = 'calculated'
        and not exists (
          select 1 from public.payroll_items pi
          where pi.payroll_week_id = v_week_id and pi.worker_id = s.worker_id
        )
      )
    );
  if v_count > 0 then
    raise exception 'PAYROLL_RECALC_REQUIRED';
  end if;

  update public.payroll_weeks
  set status = 'closed',
      closed_by = (select auth.uid()),
      closed_at = now()
  where id = v_week_id;

  return jsonb_build_object('week_id', v_week_id, 'headcount', v_headcount);
end;
$$;

revoke execute on function public.close_payroll_week(date, jsonb, jsonb) from public, anon;
grant execute on function public.close_payroll_week(date, jsonb, jsonb) to authenticated;

-- p_closed_at 은 화면에서 본 마감 시각이다. 그 사이 취소 후 재마감됐으면 거부한다.
-- closed_by, closed_at 은 이력으로 남긴다.
create function public.reopen_payroll_week(
  p_week_id uuid,
  p_closed_at timestamptz,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week_start date;
  v_week_status text;
  v_closed_at timestamptz;
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\r\n');
  v_reverted integer;
begin
  if not coalesce(public.has_role('admin'), false) then
    raise exception 'PAYROLL_FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 1 and 500 then
    raise exception 'PAYROLL_REOPEN_REASON_REQUIRED';
  end if;

  select pw.week_start into v_week_start
  from public.payroll_weeks pw
  where pw.id = p_week_id;
  if v_week_start is null then
    raise exception 'PAYROLL_NOT_CLOSED';
  end if;

  -- 근무 건을 고치려는 요청은 근무 건 다음에 마감 주차를 잠그므로(guard_shifts_update) 같은 순서로 잠근다.
  perform 1
  from public.shifts s
  where s.work_date between v_week_start and v_week_start + 6
  order by s.id
  for update;

  select pw.status, pw.closed_at into v_week_status, v_closed_at
  from public.payroll_weeks pw
  where pw.id = p_week_id
  for update;

  if v_week_status is distinct from 'closed' then
    raise exception 'PAYROLL_NOT_CLOSED';
  end if;
  if v_closed_at is distinct from p_closed_at then
    raise exception 'PAYROLL_SOURCE_CHANGED';
  end if;

  -- 주차를 먼저 열어야 근무 건 상태를 바꿀 수 있다.
  update public.payroll_weeks
  set status = 'draft',
      reopened_by = (select auth.uid()),
      reopen_reason = v_reason
  where id = p_week_id;

  update public.shifts
  set status = 'hours_entered'
  where work_date between v_week_start and v_week_start + 6
    and status = 'calculated';
  get diagnostics v_reverted = row_count;

  return jsonb_build_object('reverted', v_reverted);
end;
$$;

revoke execute on function public.reopen_payroll_week(uuid, timestamptz, text) from public, anon;
grant execute on function public.reopen_payroll_week(uuid, timestamptz, text) to authenticated;

drop policy payroll_weeks_update_hr_admin on public.payroll_weeks;
revoke update on table public.payroll_weeks from authenticated;

-- authenticated 는 audit_logs INSERT 권한이 없으므로 security definer.
create function private.audit_payroll_week_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
  v_meta jsonb;
begin
  if new.status = 'closed' and old.status <> 'closed' then
    v_action := 'payroll.close';
    select jsonb_build_object(
             'week_start', new.week_start,
             'headcount', count(*),
             'gross_total', coalesce(sum(pi.gross_pay), 0),
             'net_total', coalesce(sum(pi.net_pay), 0)
           )
    into v_meta
    from public.payroll_items pi
    where pi.payroll_week_id = new.id;
  elsif old.status = 'closed' and new.status <> 'closed' then
    v_action := 'payroll.reopen';
    v_meta := jsonb_build_object('week_start', new.week_start, 'reason', new.reopen_reason);
  else
    return null;
  end if;

  insert into public.audit_logs (actor_id, action, target_table, target_id, meta)
  values ((select auth.uid()), v_action, tg_table_name, new.id, v_meta);
  return null;
end;
$$;

revoke execute on function private.audit_payroll_week_status() from public, anon, authenticated;

create trigger audit_payroll_week_status
  after update of status on public.payroll_weeks
  for each row execute function private.audit_payroll_week_status();
