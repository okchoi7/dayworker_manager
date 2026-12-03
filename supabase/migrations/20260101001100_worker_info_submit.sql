-- Task 011-1: 근로자 인적사항 제출
--
-- 비로그인 제출은 주민번호만 알면 누구나 할 수 있으므로, 서명을 마친 적이 있는 workers 행은 덮어쓰지 않는다.
-- 1) shift_worker_drafts: 이번 제출의 입력값(계좌는 암호문). 서명 완료(Task 013) 때 workers 에 반영하고 지운다.
--    근무 건을 지우면(재제출, 만료 폐기) 함께 지워진다.
-- 2) submit_worker_info: 확인, 근로자 생성/갱신, 이전 pending 건 교체, 근무 건 생성을 한 트랜잭션으로 처리한다.
--    pending 건은 UPDATE 하지 않고 지운 뒤 새로 만든다. 그 건을 들고 있던 다른 세션은 만료 처리되어
--    새로 입력한 개인정보를 볼 수 없다.
-- 서버(service role) 전용. 평문 주민번호/계좌번호는 인자로 받지 않는다.
-- 오류 메시지는 코드 문구만 사용:
--    EVENT_NOT_OPEN, EVENT_DATE_MISMATCH, INVALID_PLANNED_TIME, BANK_UNAVAILABLE,
--    ALREADY_SUBMITTED, WORKER_NAME_MISMATCH

create table public.shift_worker_drafts (
  shift_id uuid primary key references public.shifts (id) on delete cascade,
  created_at timestamptz not null default now(),
  name text not null,
  phone text not null,
  bank_id uuid not null references public.banks (id) on delete restrict,
  account_enc text not null
);

create index shift_worker_drafts_bank_id_idx on public.shift_worker_drafts (bank_id);

-- 정책 없음: service role 만 접근한다.
alter table public.shift_worker_drafts enable row level security;
revoke all on table public.shift_worker_drafts from anon, authenticated;

-- 반환: {"shift_id": uuid, "signature_paths": [지운 동의 기록의 서명 경로]}.
-- 서명 파일은 SQL 로 지울 수 없으므로 호출한 서버가 지운다.
create function public.submit_worker_info(
  p_event_id uuid,
  p_work_date date,
  p_planned_start timestamptz,
  p_planned_end timestamptz,
  p_prev_shift_id uuid,
  p_rrn_hash text,
  p_rrn_enc text,
  p_name text,
  p_phone text,
  p_bank_id uuid,
  p_account_enc text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_status text;
  v_event_date date;
  v_worker_id uuid;
  v_worker_name text;
  v_verified boolean;
  v_old_shift_ids uuid[];
  v_old_worker_ids uuid[];
  v_signature_paths text[] := '{}';
  v_shift_id uuid;
begin
  if p_planned_start is null or p_planned_end is null or p_planned_end <= p_planned_start then
    raise exception 'INVALID_PLANNED_TIME';
  end if;

  -- 행 잠금: 제출 도중 행사가 종료되거나 일자가 바뀌지 않게 한다.
  select e.status, e.event_date into v_event_status, v_event_date
  from public.events e
  where e.id = p_event_id
  for share;
  if v_event_status is distinct from 'open' then
    raise exception 'EVENT_NOT_OPEN';
  end if;
  if v_event_date is distinct from p_work_date then
    raise exception 'EVENT_DATE_MISMATCH';
  end if;

  if not exists (select 1 from public.banks b where b.id = p_bank_id and b.is_active) then
    raise exception 'BANK_UNAVAILABLE';
  end if;

  -- 같은 주민번호의 동시 제출은 이 행 잠금에서 순서가 정해진다.
  loop
    select w.id, w.name into v_worker_id, v_worker_name
    from public.workers w
    where w.rrn_hash = p_rrn_hash
    for update;
    exit when found;

    insert into public.workers (name, phone, rrn_enc, rrn_hash, bank_id, account_enc, account_holder)
    values (p_name, p_phone, p_rrn_enc, p_rrn_hash, p_bank_id, p_account_enc, p_name)
    on conflict (rrn_hash) do nothing;
  end loop;

  v_verified :=
    exists (select 1 from public.shifts s where s.worker_id = v_worker_id and s.status <> 'pending')
    or exists (select 1 from public.payroll_items pi where pi.worker_id = v_worker_id);

  -- 이름 확인을 중복 확인보다 먼저 한다(이름이 틀린 사람에게 제출 여부를 알려 주지 않는다).
  if v_verified
     and regexp_replace(normalize(v_worker_name, NFC), '\s', '', 'g')
         is distinct from regexp_replace(normalize(p_name, NFC), '\s', '', 'g') then
    raise exception 'WORKER_NAME_MISMATCH';
  end if;

  if exists (
    select 1 from public.shifts s
    where s.event_id = p_event_id
      and (s.worker_id = v_worker_id or s.id = p_prev_shift_id)
      and (s.status <> 'pending' or exists (select 1 from public.contracts c where c.shift_id = s.id))
  ) then
    raise exception 'ALREADY_SUBMITTED';
  end if;

  if not v_verified then
    update public.workers
    set name = p_name,
        phone = p_phone,
        rrn_enc = p_rrn_enc,
        bank_id = p_bank_id,
        account_enc = p_account_enc,
        account_holder = p_name
    where id = v_worker_id;
  end if;

  -- 교체 대상: 이 근로자의 같은 행사 pending 건, 그리고 이 세션이 앞서 만든 pending 건(주민번호를 고친 경우).
  select array_agg(t.id), array_agg(t.worker_id)
  into v_old_shift_ids, v_old_worker_ids
  from (
    select s.id, s.worker_id
    from public.shifts s
    where s.event_id = p_event_id
      and (s.worker_id = v_worker_id or s.id = p_prev_shift_id)
      and s.status = 'pending'
    for update
  ) t;

  if v_old_shift_ids is not null then
    select coalesce(array_agg(c.signature_path), '{}') into v_signature_paths
    from public.consents c
    where c.shift_id = any (v_old_shift_ids);

    delete from public.consents where shift_id = any (v_old_shift_ids);
    delete from public.shifts where id = any (v_old_shift_ids);

    delete from public.workers w
    where w.id = any (v_old_worker_ids)
      and w.id <> v_worker_id
      and not exists (select 1 from public.shifts s where s.worker_id = w.id)
      and not exists (select 1 from public.payroll_items pi where pi.worker_id = w.id);
  end if;

  insert into public.shifts (event_id, worker_id, work_date, planned_start, planned_end, status)
  values (p_event_id, v_worker_id, p_work_date, p_planned_start, p_planned_end, 'pending')
  returning id into v_shift_id;

  insert into public.shift_worker_drafts (shift_id, name, phone, bank_id, account_enc)
  values (v_shift_id, p_name, p_phone, p_bank_id, p_account_enc);

  return jsonb_build_object('shift_id', v_shift_id, 'signature_paths', to_jsonb(v_signature_paths));
end;
$$;

-- Supabase 기본 권한이 anon/authenticated 에 EXECUTE 를 주므로 명시적으로 회수한다.
revoke execute on function public.submit_worker_info(
  uuid, date, timestamptz, timestamptz, uuid, text, text, text, text, uuid, text
) from public, anon, authenticated;
grant execute on function public.submit_worker_info(
  uuid, date, timestamptz, timestamptz, uuid, text, text, text, text, uuid, text
) to service_role;
