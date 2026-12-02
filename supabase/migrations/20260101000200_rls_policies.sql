-- Task 003-2b: RLS 활성화, 최소 GRANT, 역할별 정책 (모두 TO authenticated)
-- 역할: admin / banquet / hr / finance. 정책에서는 (select public.has_role(...))로 감싸 initplan 캐시를 유도한다.

alter table public.profiles enable row level security;
alter table public.wage_rates enable row level security;
alter table public.insurance_rates enable row level security;
alter table public.banks enable row level security;
alter table public.public_holidays enable row level security;
alter table public.app_settings enable row level security;
alter table public.events enable row level security;
alter table public.workers enable row level security;
alter table public.consent_templates enable row level security;
alter table public.contract_templates enable row level security;
alter table public.shifts enable row level security;
alter table public.consents enable row level security;
alter table public.contracts enable row level security;
alter table public.payroll_weeks enable row level security;
alter table public.payroll_items enable row level security;
alter table public.audit_logs enable row level security;
alter table public.message_logs enable row level security;

-- ---------------------------------------------------------------
-- GRANT (정책이 허용하는 동작에만 최소 부여)
-- ---------------------------------------------------------------
grant select, insert, update, delete on table
  public.profiles, public.wage_rates, public.insurance_rates, public.banks,
  public.public_holidays, public.app_settings, public.events,
  public.consent_templates, public.contract_templates,
  public.payroll_weeks, public.payroll_items, public.message_logs
to authenticated;

grant select on table public.shifts, public.consents, public.contracts, public.audit_logs to authenticated;
-- shifts: 근무시간 입력에 필요한 컬럼만 UPDATE
grant update (actual_start, actual_end, break_minutes, status, hours_entered_by) on public.shifts to authenticated;

-- workers: 암호문/해시 컬럼(rrn_enc, account_enc, rrn_hash)은 부여하지 않음
grant select (id, name, phone, bank_id, account_holder, created_at, updated_at) on public.workers to authenticated;

-- ---------------------------------------------------------------
-- profiles: 본인 SELECT, admin 전체 CRUD
-- ---------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using ((select public.has_role('admin')));
create policy profiles_insert_admin on public.profiles
  for insert to authenticated
  with check ((select public.has_role('admin')));
create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select public.has_role('admin')))
  with check ((select public.has_role('admin')));
create policy profiles_delete_admin on public.profiles
  for delete to authenticated
  using ((select public.has_role('admin')));

-- ---------------------------------------------------------------
-- 기준 정보 / 템플릿: 직원 4역할 SELECT, admin INSERT/UPDATE/DELETE
-- ---------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'wage_rates','insurance_rates','banks','public_holidays','app_settings',
    'consent_templates','contract_templates'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.has_role(%L, %L, %L, %L)))',
      t || '_select_staff', t, 'admin', 'banquet', 'hr', 'finance');
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select public.has_role(%L)))',
      t || '_insert_admin', t, 'admin');
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select public.has_role(%L))) with check ((select public.has_role(%L)))',
      t || '_update_admin', t, 'admin', 'admin');
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select public.has_role(%L)))',
      t || '_delete_admin', t, 'admin');
  end loop;
end $$;

-- ---------------------------------------------------------------
-- events: banquet + admin CRUD
-- ---------------------------------------------------------------
create policy events_select_banquet_admin on public.events
  for select to authenticated
  using ((select public.has_role('admin', 'banquet')));
create policy events_insert_banquet_admin on public.events
  for insert to authenticated
  with check ((select public.has_role('admin', 'banquet')));
create policy events_update_banquet_admin on public.events
  for update to authenticated
  using ((select public.has_role('admin', 'banquet')))
  with check ((select public.has_role('admin', 'banquet')));
create policy events_delete_banquet_admin on public.events
  for delete to authenticated
  using ((select public.has_role('admin', 'banquet')));

-- ---------------------------------------------------------------
-- shifts: banquet/hr/admin SELECT (hr는 급여 계산 근거 확인용), banquet+admin UPDATE. INSERT/DELETE 없음(service role)
-- ---------------------------------------------------------------
create policy shifts_select_staff on public.shifts
  for select to authenticated
  using ((select public.has_role('admin', 'banquet', 'hr')));
create policy shifts_update_banquet_admin on public.shifts
  for update to authenticated
  using ((select public.has_role('admin', 'banquet')))
  with check ((select public.has_role('admin', 'banquet')));

-- ---------------------------------------------------------------
-- workers: banquet/hr/admin SELECT (컬럼 GRANT로 암호문 차단), finance는 closed 주차 급여 대상자만
-- ---------------------------------------------------------------
create policy workers_select_banquet_hr_admin on public.workers
  for select to authenticated
  using ((select public.has_role('admin', 'banquet', 'hr')));
create policy workers_select_finance_closed on public.workers
  for select to authenticated
  using (
    (select public.has_role('finance'))
    and exists (
      select 1
      from public.payroll_items pi
      join public.payroll_weeks pw on pw.id = pi.payroll_week_id
      where pi.worker_id = workers.id
        and pw.status = 'closed'
    )
  );

-- ---------------------------------------------------------------
-- consents, contracts: banquet + admin SELECT만
-- ---------------------------------------------------------------
create policy consents_select_banquet_admin on public.consents
  for select to authenticated
  using ((select public.has_role('admin', 'banquet')));
create policy contracts_select_banquet_admin on public.contracts
  for select to authenticated
  using ((select public.has_role('admin', 'banquet')));

-- ---------------------------------------------------------------
-- payroll_weeks: hr+admin CRUD, finance는 closed만 SELECT
-- ---------------------------------------------------------------
create policy payroll_weeks_select_hr_admin on public.payroll_weeks
  for select to authenticated
  using ((select public.has_role('admin', 'hr')));
create policy payroll_weeks_select_finance_closed on public.payroll_weeks
  for select to authenticated
  using ((select public.has_role('finance')) and status = 'closed');
create policy payroll_weeks_insert_hr_admin on public.payroll_weeks
  for insert to authenticated
  with check ((select public.has_role('admin', 'hr')));
create policy payroll_weeks_update_hr_admin on public.payroll_weeks
  for update to authenticated
  using ((select public.has_role('admin', 'hr')))
  with check ((select public.has_role('admin', 'hr')));
create policy payroll_weeks_delete_hr_admin on public.payroll_weeks
  for delete to authenticated
  using ((select public.has_role('admin', 'hr')));

-- ---------------------------------------------------------------
-- payroll_items: hr+admin CRUD, finance는 소속 주차가 closed인 행만 SELECT
-- ---------------------------------------------------------------
create policy payroll_items_select_hr_admin on public.payroll_items
  for select to authenticated
  using ((select public.has_role('admin', 'hr')));
create policy payroll_items_select_finance_closed on public.payroll_items
  for select to authenticated
  using (
    (select public.has_role('finance'))
    and exists (
      select 1 from public.payroll_weeks pw
      where pw.id = payroll_items.payroll_week_id
        and pw.status = 'closed'
    )
  );
create policy payroll_items_insert_hr_admin on public.payroll_items
  for insert to authenticated
  with check ((select public.has_role('admin', 'hr')));
create policy payroll_items_update_hr_admin on public.payroll_items
  for update to authenticated
  using ((select public.has_role('admin', 'hr')))
  with check ((select public.has_role('admin', 'hr')));
create policy payroll_items_delete_hr_admin on public.payroll_items
  for delete to authenticated
  using ((select public.has_role('admin', 'hr')));

-- ---------------------------------------------------------------
-- message_logs: hr+admin CRUD, finance SELECT
-- ---------------------------------------------------------------
create policy message_logs_select_staff on public.message_logs
  for select to authenticated
  using ((select public.has_role('admin', 'hr', 'finance')));
create policy message_logs_insert_hr_admin on public.message_logs
  for insert to authenticated
  with check ((select public.has_role('admin', 'hr')));
create policy message_logs_update_hr_admin on public.message_logs
  for update to authenticated
  using ((select public.has_role('admin', 'hr')))
  with check ((select public.has_role('admin', 'hr')));
create policy message_logs_delete_hr_admin on public.message_logs
  for delete to authenticated
  using ((select public.has_role('admin', 'hr')));

-- ---------------------------------------------------------------
-- audit_logs: admin SELECT만 (INSERT는 service role)
-- ---------------------------------------------------------------
create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using ((select public.has_role('admin')));
