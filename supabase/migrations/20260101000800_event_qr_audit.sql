-- Task 009-1: QR 토큰 재발급 감사 로그
--
-- qr_token 이 바뀌면 같은 트랜잭션에서 audit_logs(event.qr_reissue)에 기록한다.
-- banquet/admin 은 REST API 로도 토큰을 바꿀 수 있으므로 DB 에서 남긴다.
-- 토큰 값은 접속 권한이므로 기록하지 않는다.

-- authenticated 는 audit_logs INSERT 권한이 없으므로 security definer.
create function private.audit_event_qr_reissue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, action, target_table, target_id)
  values ((select auth.uid()), 'event.qr_reissue', 'events', new.id);
  return null;
end;
$$;

create trigger audit_event_qr_reissue
  after update on public.events
  for each row
  when (old.qr_token is distinct from new.qr_token)
  execute function private.audit_event_qr_reissue();

-- 트리거 함수는 직접 호출할 수 없게 실행 권한 회수
revoke execute on function private.audit_event_qr_reissue() from public, anon, authenticated;
