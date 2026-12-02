-- Task 003-1: 스키마 (RLS/GRANT는 후속 마이그레이션에서 처리)

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 기준 정보
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null,
  role text not null check (role in ('admin','banquet','hr','finance')),
  is_active boolean not null default true
);

create table public.wage_rates (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  effective_from date not null unique,
  hourly_wage integer not null check (hourly_wage > 0),
  created_by uuid references auth.users (id) on delete set null
);

create table public.insurance_rates (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  effective_from date not null unique,
  rate numeric(6,5) not null check (rate >= 0 and rate <= 1),
  created_by uuid references auth.users (id) on delete set null
);

create table public.banks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true
);

create table public.public_holidays (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  holiday_date date not null unique,
  name text not null
);

create table public.app_settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  key text not null unique,
  value jsonb not null
);

-- 행사 / 근로자
create table public.events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  event_date date not null,
  work_place text not null default '호텔식음료팀 연회장',
  work_task text not null default '홀서빙',
  expected_headcount integer check (expected_headcount is null or expected_headcount >= 0),
  qr_token text not null unique,
  status text not null default 'draft' check (status in ('draft','open','closed')),
  created_by uuid references auth.users (id) on delete set null
);

create table public.workers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  phone text not null,
  rrn_enc text not null,
  rrn_hash text not null unique,
  bank_id uuid references public.banks (id) on delete restrict,
  account_enc text not null,
  account_holder text not null
);

-- 동의서 / 계약서 템플릿
create table public.consent_templates (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null unique,
  body text not null,
  items jsonb not null default '[]'::jsonb,
  effective_from date not null
);

create table public.contract_templates (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null unique,
  body text not null,
  effective_from date not null
);

-- 근무 건
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  event_id uuid not null references public.events (id) on delete restrict,
  worker_id uuid not null references public.workers (id) on delete restrict,
  work_date date not null,
  planned_start timestamptz not null,
  planned_end timestamptz not null,
  actual_start timestamptz,
  actual_end timestamptz,
  break_minutes integer check (break_minutes is null or break_minutes >= 0),
  status text not null default 'pending' check (status in ('pending','submitted','hours_entered','calculated')),
  hours_entered_by uuid references auth.users (id) on delete set null,
  unique (event_id, worker_id)
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  shift_id uuid not null unique references public.shifts (id) on delete restrict,
  template_id uuid not null references public.consent_templates (id) on delete restrict,
  item_results jsonb not null default '{}'::jsonb,
  agreed_at timestamptz not null default now(),
  ip text,
  user_agent text,
  signature_path text not null
);

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  shift_id uuid not null unique references public.shifts (id) on delete restrict,
  template_id uuid not null references public.contract_templates (id) on delete restrict,
  body_snapshot text not null,
  body_hash text not null,
  signature_path text not null,
  signed_at timestamptz not null default now(),
  pdf_path text
);

-- 급여
create table public.payroll_weeks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  week_start date not null unique,
  week_end date not null,
  status text not null default 'draft' check (status in ('none','draft','closed')),
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz,
  reopened_by uuid references auth.users (id) on delete set null,
  reopen_reason text
);

create table public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  payroll_week_id uuid not null references public.payroll_weeks (id) on delete restrict,
  worker_id uuid not null references public.workers (id) on delete restrict,
  day_hours numeric(5,2) not null default 0 check (day_hours >= 0),
  night_hours numeric(5,2) not null default 0 check (night_hours >= 0),
  overtime_hours numeric(5,2) not null default 0 check (overtime_hours >= 0),
  holiday_hours numeric(5,2) not null default 0 check (holiday_hours >= 0),
  base_pay integer not null default 0 check (base_pay >= 0),
  weekly_holiday_pay integer not null default 0 check (weekly_holiday_pay >= 0),
  night_pay integer not null default 0 check (night_pay >= 0),
  overtime_pay integer not null default 0 check (overtime_pay >= 0),
  holiday_pay integer not null default 0 check (holiday_pay >= 0),
  gross_pay integer not null default 0 check (gross_pay >= 0),
  employment_insurance integer not null default 0 check (employment_insurance >= 0),
  deduction integer not null default 0 check (deduction >= 0),
  net_pay integer not null default 0 check (net_pay >= 0),
  applied_wage integer not null check (applied_wage > 0),
  applied_ins_rate numeric(6,5) not null check (applied_ins_rate >= 0 and applied_ins_rate <= 1),
  is_manually_edited boolean not null default false,
  unique (payroll_week_id, worker_id)
);

-- 로그
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_table text,
  target_id uuid,
  meta jsonb not null default '{}'::jsonb
);

create table public.message_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  payroll_item_id uuid not null references public.payroll_items (id) on delete restrict,
  channel text not null,
  status text not null default 'pending' check (status in ('pending','success','failed')),
  sent_at timestamptz,
  error text
);

-- 인덱스 (FK 및 조회용)
create index events_created_by_idx on public.events (created_by);
create index events_event_date_idx on public.events (event_date);
create index wage_rates_created_by_idx on public.wage_rates (created_by);
create index insurance_rates_created_by_idx on public.insurance_rates (created_by);
create index workers_bank_id_idx on public.workers (bank_id);
create index shifts_worker_id_idx on public.shifts (worker_id);
create index shifts_hours_entered_by_idx on public.shifts (hours_entered_by);
create index shifts_work_date_idx on public.shifts (work_date);
create index consents_template_id_idx on public.consents (template_id);
create index contracts_template_id_idx on public.contracts (template_id);
create index payroll_weeks_closed_by_idx on public.payroll_weeks (closed_by);
create index payroll_weeks_reopened_by_idx on public.payroll_weeks (reopened_by);
create index payroll_items_worker_id_idx on public.payroll_items (worker_id);
create index message_logs_payroll_item_id_idx on public.message_logs (payroll_item_id);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_id_idx on public.audit_logs (actor_id);
-- shifts.event_id, payroll_items.payroll_week_id, consents/contracts.shift_id 는 UNIQUE 인덱스가 선두 컬럼으로 커버

-- updated_at 트리거
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','wage_rates','insurance_rates','banks','public_holidays','app_settings',
    'events','workers','consent_templates','consents','contract_templates','contracts',
    'shifts','payroll_weeks','payroll_items','audit_logs','message_logs'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- RLS 활성화 전까지 API 노출 차단 (2단계에서 필요한 GRANT 재부여)
revoke all on table
  public.profiles, public.wage_rates, public.insurance_rates, public.banks, public.public_holidays,
  public.app_settings, public.events, public.workers, public.consent_templates, public.consents,
  public.contract_templates, public.contracts, public.shifts, public.payroll_weeks,
  public.payroll_items, public.audit_logs, public.message_logs
from anon, authenticated;
revoke execute on function public.set_updated_at() from anon, authenticated;
