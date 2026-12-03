-- Task 018: 급여 계산 저장
--
-- 1) save_payroll_calculation: 서버가 계산한 주급을 한 트랜잭션으로 저장하고 근무 건을 calculated 로 바꾼다.
--    hr 에는 shifts UPDATE 정책이 없다. 정책을 추가하면 근무시간까지 고칠 수 있으므로,
--    security definer 함수에서 역할을 확인하고 status 만 바꾼다.
--    오류 코드: PAYROLL_FORBIDDEN(42501), PAYROLL_INPUT_INVALID, PAYROLL_WEEK_CLOSED, PAYROLL_NO_SHIFTS,
--    PAYROLL_SOURCE_CHANGED, PAYROLL_MANUAL_ITEMS, PAYROLL_NEGATIVE_NET(detail: worker_id)
-- 2) audit_payroll_edit: hr 은 payroll_items 를 REST 로도 고칠 수 있으므로 수정 이력은 DB 에서 남긴다.

-- p_shifts: [{shift_id, updated_at}] 계산에 사용한 그 주의 근무 건 전체
-- p_items : [{worker_id, day_hours, night_hours, overtime_hours, holiday_hours, base_pay, weekly_holiday_pay,
--            night_pay, overtime_pay, holiday_pay, gross_pay, employment_insurance, applied_wage, applied_ins_rate}]
-- p_manual_mode: null(수기 수정 건이 있으면 거부) / 'keep'(유지) / 'overwrite'(덮어쓰기)
-- 예수금(deduction)은 받지 않고 저장된 값을 유지하며, 차인지급액은 여기서 다시 뺀다.
create function public.save_payroll_calculation(
  p_week_start date,
  p_shifts jsonb,
  p_items jsonb,
  p_manual_mode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week_id uuid;
  v_week_status text;
  v_shift_ids uuid[];
  v_worker_ids uuid[];
  v_stale boolean;
  v_negative uuid;
  v_saved integer;
  v_kept integer := 0;
begin
  if not coalesce(public.has_role('admin', 'hr'), false) then
    raise exception 'PAYROLL_FORBIDDEN' using errcode = '42501';
  end if;
  if p_week_start is null
     or extract(isodow from p_week_start) <> 1
     or jsonb_typeof(p_shifts) is distinct from 'array'
     or jsonb_typeof(p_items) is distinct from 'array'
     or (p_manual_mode is not null and p_manual_mode not in ('keep', 'overwrite')) then
    raise exception 'PAYROLL_INPUT_INVALID';
  end if;

  -- 주차 행을 잠가 같은 주의 계산과 마감을 순서대로 처리한다.
  insert into public.payroll_weeks (week_start, week_end, status)
  values (p_week_start, p_week_start + 6, 'draft')
  on conflict (week_start) do nothing;

  select pw.id, pw.status into v_week_id, v_week_status
  from public.payroll_weeks pw
  where pw.week_start = p_week_start
  for update;

  if v_week_status = 'closed' then
    raise exception 'PAYROLL_WEEK_CLOSED';
  elsif v_week_status = 'none' then
    update public.payroll_weeks set status = 'draft' where id = v_week_id;
  end if;

  -- 계산에 쓴 근무 건이 지금의 대상과 정확히 같은지 확인한다(추가, 수정, 누락 모두 거부).
  select
    array_agg(t.id),
    array_agg(distinct t.worker_id),
    bool_or(x.shift_id is null or x.updated_at is distinct from t.updated_at)
  into v_shift_ids, v_worker_ids, v_stale
  from (
    select s.id, s.worker_id, s.updated_at
    from public.shifts s
    where s.work_date between p_week_start and p_week_start + 6
      and s.status in ('hours_entered', 'calculated')
    order by s.id
    for update
  ) t
  left join jsonb_to_recordset(p_shifts) as x(shift_id uuid, updated_at timestamptz)
    on x.shift_id = t.id;

  if v_shift_ids is null then
    raise exception 'PAYROLL_NO_SHIFTS';
  end if;
  if v_stale or jsonb_array_length(p_shifts) <> cardinality(v_shift_ids) then
    raise exception 'PAYROLL_SOURCE_CHANGED';
  end if;

  -- 항목은 근무자마다 정확히 하나여야 한다.
  if jsonb_array_length(p_items) <> cardinality(v_worker_ids)
     or exists (
       select 1
       from unnest(v_worker_ids) as w(id)
       where not exists (
         select 1 from jsonb_to_recordset(p_items) as i(worker_id uuid) where i.worker_id = w.id
       )
     ) then
    raise exception 'PAYROLL_SOURCE_CHANGED';
  end if;

  -- 저장 중 수기 수정과 겹치지 않게 기존 항목을 잠근다.
  perform 1
  from public.payroll_items pi
  where pi.payroll_week_id = v_week_id
  order by pi.id
  for update;

  if exists (
    select 1 from public.payroll_items pi
    where pi.payroll_week_id = v_week_id
      and pi.worker_id = any (v_worker_ids)
      and pi.is_manually_edited
  ) then
    if p_manual_mode is null then
      raise exception 'PAYROLL_MANUAL_ITEMS';
    elsif p_manual_mode = 'keep' then
      select count(*) into v_kept
      from public.payroll_items pi
      where pi.payroll_week_id = v_week_id
        and pi.worker_id = any (v_worker_ids)
        and pi.is_manually_edited;
    end if;
  end if;

  -- 예수금을 뺀 차인지급액이 음수가 되는 근무자가 있으면 전체를 되돌린다.
  select i.worker_id into v_negative
  from jsonb_to_recordset(p_items) as i(worker_id uuid, gross_pay integer, employment_insurance integer)
  join public.payroll_items pi
    on pi.payroll_week_id = v_week_id and pi.worker_id = i.worker_id
  where not (pi.is_manually_edited and p_manual_mode is not distinct from 'keep')
    and i.gross_pay - i.employment_insurance - pi.deduction < 0
  limit 1;
  if v_negative is not null then
    raise exception 'PAYROLL_NEGATIVE_NET' using detail = v_negative::text;
  end if;

  insert into public.payroll_items as target (
    payroll_week_id, worker_id, day_hours, night_hours, overtime_hours, holiday_hours,
    base_pay, weekly_holiday_pay, night_pay, overtime_pay, holiday_pay,
    gross_pay, employment_insurance, deduction, net_pay, applied_wage, applied_ins_rate, is_manually_edited
  )
  select
    v_week_id, i.worker_id, i.day_hours, i.night_hours, i.overtime_hours, i.holiday_hours,
    i.base_pay, i.weekly_holiday_pay, i.night_pay, i.overtime_pay, i.holiday_pay,
    i.gross_pay, i.employment_insurance, coalesce(pi.deduction, 0),
    i.gross_pay - i.employment_insurance - coalesce(pi.deduction, 0),
    i.applied_wage, i.applied_ins_rate, false
  from jsonb_to_recordset(p_items) as i(
    worker_id uuid,
    day_hours numeric,
    night_hours numeric,
    overtime_hours numeric,
    holiday_hours numeric,
    base_pay integer,
    weekly_holiday_pay integer,
    night_pay integer,
    overtime_pay integer,
    holiday_pay integer,
    gross_pay integer,
    employment_insurance integer,
    applied_wage integer,
    applied_ins_rate numeric
  )
  left join public.payroll_items pi
    on pi.payroll_week_id = v_week_id and pi.worker_id = i.worker_id
  where not coalesce(pi.is_manually_edited and p_manual_mode = 'keep', false)
  order by i.worker_id
  on conflict (payroll_week_id, worker_id) do update
  set day_hours = excluded.day_hours,
      night_hours = excluded.night_hours,
      overtime_hours = excluded.overtime_hours,
      holiday_hours = excluded.holiday_hours,
      base_pay = excluded.base_pay,
      weekly_holiday_pay = excluded.weekly_holiday_pay,
      night_pay = excluded.night_pay,
      overtime_pay = excluded.overtime_pay,
      holiday_pay = excluded.holiday_pay,
      gross_pay = excluded.gross_pay,
      employment_insurance = excluded.employment_insurance,
      net_pay = excluded.net_pay,
      applied_wage = excluded.applied_wage,
      applied_ins_rate = excluded.applied_ins_rate,
      is_manually_edited = false;
  get diagnostics v_saved = row_count;

  -- calculated -> calculated 는 가드가 거부하므로 hours_entered 만 바꾼다.
  update public.shifts
  set status = 'calculated'
  where id = any (v_shift_ids)
    and status = 'hours_entered';

  return jsonb_build_object('saved', v_saved, 'kept', v_kept);
end;
$$;

revoke execute on function public.save_payroll_calculation(date, jsonb, jsonb, text) from public, anon;
grant execute on function public.save_payroll_calculation(date, jsonb, jsonb, text) to authenticated;

-- 급여 항목의 값이 바뀌면 같은 트랜잭션에서 audit_logs(payroll.edit)에 남긴다. meta 에는 금액과 시간만 담는다.
-- authenticated 는 audit_logs INSERT 권한이 없으므로 security definer.
create function private.audit_payroll_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ignored constant text[] := array['id', 'created_at', 'updated_at', 'payroll_week_id', 'worker_id'];
  v_old jsonb := to_jsonb(old) - v_ignored;
  v_new jsonb := to_jsonb(new) - v_ignored;
begin
  if v_old = v_new then
    return null;
  end if;

  insert into public.audit_logs (actor_id, action, target_table, target_id, meta)
  values ((select auth.uid()), 'payroll.edit', tg_table_name, new.id,
          jsonb_build_object('old', v_old, 'new', v_new));
  return null;
end;
$$;

revoke execute on function private.audit_payroll_edit() from public, anon, authenticated;

create trigger audit_payroll_edit
  after update on public.payroll_items
  for each row execute function private.audit_payroll_edit();
