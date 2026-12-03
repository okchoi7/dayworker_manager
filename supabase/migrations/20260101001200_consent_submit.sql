-- Task 012-1: 개인정보 수집·이용 동의 저장
--
-- 1) record_consent: 행사/근무 건/활성 동의서 확인과 동의 이력 생성을 한 트랜잭션으로 처리한다.
--    서명 이미지는 호출 전에 서버가 올린다. 'exists' 를 받거나 실패하면 호출한 서버가 지운다.
-- 2) 동의 이력이 참조하는 동의서는 수정할 수 없다(당시 문구 보존). 문구 변경은 새 version 추가로 한다.
--    삭제는 consents.template_id 의 on delete restrict 가 막는다.
-- 서버(service role) 전용. 오류 메시지는 코드 문구만 사용:
--    EVENT_NOT_OPEN, SHIFT_NOT_FOUND, TEMPLATE_CHANGED, CONSENT_TEMPLATE_IN_USE

-- 반환: 'created' 또는 'exists'(이미 동의한 근무 건).
create function public.record_consent(
  p_shift_id uuid,
  p_event_id uuid,
  p_template_id uuid,
  p_item_results jsonb,
  p_ip text,
  p_user_agent text,
  p_signature_path text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_status text;
  v_shift_status text;
  v_active_id uuid;
begin
  -- 잠금 순서는 submit_worker_info 와 같다(events, shifts). 재제출이 근무 건을 교체하는 동안에는
  -- 기다렸다가 SHIFT_NOT_FOUND 가 되고, 먼저 저장하면 재제출이 이 동의 기록을 함께 지운다.
  select e.status into v_event_status
  from public.events e
  where e.id = p_event_id
  for share;
  if v_event_status is distinct from 'open' then
    raise exception 'EVENT_NOT_OPEN';
  end if;

  select s.status into v_shift_status
  from public.shifts s
  where s.id = p_shift_id and s.event_id = p_event_id
  for update;
  if v_shift_status is null then
    raise exception 'SHIFT_NOT_FOUND';
  end if;

  if exists (select 1 from public.consents c where c.shift_id = p_shift_id) then
    return 'exists';
  end if;
  if v_shift_status <> 'pending' then
    raise exception 'SHIFT_NOT_FOUND';
  end if;

  -- 활성 동의서: 적용일이 지난 것 중 가장 높은 version. 잠금은 저장 도중의 문구 수정을 막는다.
  select t.id into v_active_id
  from public.consent_templates t
  where t.effective_from <= (now() at time zone 'Asia/Seoul')::date
  order by t.version desc
  limit 1
  for share;
  if v_active_id is distinct from p_template_id then
    raise exception 'TEMPLATE_CHANGED';
  end if;

  insert into public.consents (shift_id, template_id, item_results, ip, user_agent, signature_path)
  values (p_shift_id, p_template_id, p_item_results, p_ip, p_user_agent, p_signature_path);

  return 'created';
end;
$$;

-- Supabase 기본 권한이 anon/authenticated 에 EXECUTE 를 주므로 명시적으로 회수한다.
revoke execute on function public.record_consent(uuid, uuid, uuid, jsonb, text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_consent(uuid, uuid, uuid, jsonb, text, text, text)
  to service_role;

-- security definer: 호출자의 RLS 때문에 동의 이력이 안 보여 가드가 우회되지 않게 한다.
create function private.guard_consent_templates_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.id, new.version, new.body, new.items, new.effective_from)
       is distinct from (old.id, old.version, old.body, old.items, old.effective_from)
     and exists (select 1 from public.consents c where c.template_id = old.id) then
    raise exception 'CONSENT_TEMPLATE_IN_USE';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_consent_templates_update() from public, anon, authenticated;

create trigger guard_consent_templates_update
  before update on public.consent_templates
  for each row execute function private.guard_consent_templates_update();
