-- Task 013-2: 전자 근로계약서 서명
--
-- 1) sign_contract: 확인, 계약서 저장, 근무 건 제출(pending -> submitted), 임시 입력값의 workers 반영과 삭제를
--    한 트랜잭션으로 처리한다. 서명 이미지는 호출 전에 서버가 올린다. 'exists' 를 받거나 실패하면 호출한 서버가 지운다.
--    본문과 해시는 서버가 만든다. 근로자가 확인한 본문과 같은지는 호출 전에 서버가 해시로 비교한다.
-- 2) 저장한 계약서의 본문/해시/서명은 수정할 수 없다. pdf_path 만 나중에 채운다(Task 026).
-- 서버(service role) 전용. 오류 메시지는 코드 문구만 사용:
--    EVENT_NOT_OPEN, SHIFT_NOT_FOUND, EVENT_DATE_MISMATCH, CONTRACT_CHANGED, CONSENT_REQUIRED,
--    TEMPLATE_CHANGED, WORKER_NAME_MISMATCH, CONTRACT_IMMUTABLE
--    (마감 주차는 guard_shifts_update 의 PAYROLL_WEEK_CLOSED)

-- 반환: 'created' 또는 'exists'(이미 서명한 근무 건).
create function public.sign_contract(
  p_shift_id uuid,
  p_event_id uuid,
  p_template_id uuid,
  p_work_place text,
  p_work_task text,
  p_body text,
  p_body_hash text,
  p_signature_path text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_status text;
  v_event_date date;
  v_work_place text;
  v_work_task text;
  v_worker_id uuid;
  v_worker_name text;
  v_shift_status text;
  v_work_date date;
  v_active_id uuid;
  v_draft public.shift_worker_drafts%rowtype;
begin
  -- 잠금 순서는 submit_worker_info 와 같아야 한다(events, workers, shifts). 다르면 교착이 생긴다.
  select e.status, e.event_date, e.work_place, e.work_task
  into v_event_status, v_event_date, v_work_place, v_work_task
  from public.events e
  where e.id = p_event_id
  for share;
  if v_event_status is distinct from 'open' then
    raise exception 'EVENT_NOT_OPEN';
  end if;

  -- 근로자를 먼저 잠그기 위해 잠금 없이 읽고, 근무 건은 잠근 뒤 다시 확인한다.
  select s.worker_id into v_worker_id
  from public.shifts s
  where s.id = p_shift_id and s.event_id = p_event_id;
  if v_worker_id is null then
    raise exception 'SHIFT_NOT_FOUND';
  end if;

  -- 같은 근로자의 동시 서명은 이 행 잠금에서 순서가 정해진다.
  select w.name into v_worker_name
  from public.workers w
  where w.id = v_worker_id
  for update;

  select s.status, s.work_date into v_shift_status, v_work_date
  from public.shifts s
  where s.id = p_shift_id and s.event_id = p_event_id
  for update;
  if v_shift_status is null then
    raise exception 'SHIFT_NOT_FOUND';
  end if;

  if exists (select 1 from public.contracts c where c.shift_id = p_shift_id) then
    return 'exists';
  end if;
  if v_shift_status <> 'pending' then
    raise exception 'SHIFT_NOT_FOUND';
  end if;
  if v_work_date is distinct from v_event_date then
    raise exception 'EVENT_DATE_MISMATCH';
  end if;
  -- 본문을 만든 뒤 근무장소나 업무가 바뀌었으면 거부한다.
  if v_work_place is distinct from p_work_place or v_work_task is distinct from p_work_task then
    raise exception 'CONTRACT_CHANGED';
  end if;
  if not exists (select 1 from public.consents c where c.shift_id = p_shift_id) then
    raise exception 'CONSENT_REQUIRED';
  end if;

  -- 활성 계약서 양식: 적용일이 지난 것 중 가장 높은 version.
  select t.id into v_active_id
  from public.contract_templates t
  where t.effective_from <= (now() at time zone 'Asia/Seoul')::date
  order by t.version desc
  limit 1
  for share;
  if v_active_id is distinct from p_template_id then
    raise exception 'TEMPLATE_CHANGED';
  end if;

  select * into v_draft
  from public.shift_worker_drafts d
  where d.shift_id = p_shift_id;
  if not found then
    raise exception 'SHIFT_NOT_FOUND';
  end if;

  -- 인적사항 제출 뒤에 같은 근로자가 다른 근무 건을 먼저 서명했을 수 있으므로 이름을 다시 확인한다.
  if (
    exists (
      select 1 from public.shifts s
      where s.worker_id = v_worker_id and s.id <> p_shift_id and s.status <> 'pending'
    )
    or exists (select 1 from public.payroll_items pi where pi.worker_id = v_worker_id)
  )
  and regexp_replace(normalize(v_worker_name, NFC), '\s', '', 'g')
      is distinct from regexp_replace(normalize(v_draft.name, NFC), '\s', '', 'g') then
    raise exception 'WORKER_NAME_MISMATCH';
  end if;

  insert into public.contracts (shift_id, template_id, body_snapshot, body_hash, signature_path)
  values (p_shift_id, p_template_id, p_body, p_body_hash, p_signature_path);

  update public.shifts set status = 'submitted' where id = p_shift_id;

  update public.workers
  set name = v_draft.name,
      phone = v_draft.phone,
      bank_id = v_draft.bank_id,
      account_enc = v_draft.account_enc,
      account_holder = v_draft.name
  where id = v_worker_id;

  delete from public.shift_worker_drafts where shift_id = p_shift_id;

  return 'created';
end;
$$;

-- Supabase 기본 권한이 anon/authenticated 에 EXECUTE 를 주므로 명시적으로 회수한다.
revoke execute on function public.sign_contract(uuid, uuid, uuid, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.sign_contract(uuid, uuid, uuid, text, text, text, text, text)
  to service_role;

create function private.guard_contracts_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (new.id, new.shift_id, new.template_id, new.body_snapshot, new.body_hash, new.signature_path,
      new.signed_at)
       is distinct from
     (old.id, old.shift_id, old.template_id, old.body_snapshot, old.body_hash, old.signature_path,
      old.signed_at) then
    raise exception 'CONTRACT_IMMUTABLE';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_contracts_update() from public, anon, authenticated;

create trigger guard_contracts_update
  before update on public.contracts
  for each row execute function private.guard_contracts_update();
