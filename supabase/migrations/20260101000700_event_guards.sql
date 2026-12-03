-- Task 008-1: 행사 가드
--
-- RLS 는 banquet/admin 의 REST API 직접 쓰기를 허용하므로, 행사 규칙은 DB 에서도 보장한다.
-- 1) 상태: 생성은 draft 만. 전환은 draft->open, open->closed, closed->open 만 허용
--    (lib/domain/status.ts 의 EVENT_TRANSITIONS 와 같아야 한다).
-- 2) 제출된(pending 이 아닌) 근무 건이 있으면 일자/근무장소/업무 변경 불가(서명한 계약서와 불일치 방지).
-- 3) created_by 는 로그인 사용자로 강제하고 이후 바꿀 수 없다.
-- 4) qr_token 은 32바이트 base64url(43자)만 허용. 재발급(Task 009)을 위해 값 변경은 막지 않는다.
-- 오류 메시지는 코드 문구만 사용:
--    EVENT_INVALID_TRANSITION, EVENT_HAS_SUBMISSIONS, EVENT_CREATOR_IMMUTABLE

alter table public.events
  add constraint events_qr_token_format check (qr_token ~ '^[A-Za-z0-9_-]{43}$');

-- security invoker: events 를 쓸 수 있는 역할(banquet/admin)은 shifts 를 모두 조회할 수 있다.
create function public.guard_events_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'EVENT_INVALID_TRANSITION';
    end if;
    if (select auth.uid()) is not null then
      new.created_by := (select auth.uid());
    end if;
    return new;
  end if;

  if new.status is distinct from old.status
     and not (
       (old.status = 'draft'  and new.status = 'open') or
       (old.status = 'open'   and new.status = 'closed') or
       (old.status = 'closed' and new.status = 'open')
     ) then
    raise exception 'EVENT_INVALID_TRANSITION';
  end if;

  -- 작성자 계정 삭제에 따른 NULL 처리(FK on delete set null)는 테이블 소유자 권한으로 실행된다.
  if new.created_by is distinct from old.created_by
     and (new.created_by is not null or current_user in ('anon', 'authenticated')) then
    raise exception 'EVENT_CREATOR_IMMUTABLE';
  end if;

  if (new.event_date is distinct from old.event_date
      or new.work_place is distinct from old.work_place
      or new.work_task is distinct from old.work_task)
     and exists (
       select 1 from public.shifts s
       where s.event_id = old.id and s.status <> 'pending'
     ) then
    raise exception 'EVENT_HAS_SUBMISSIONS';
  end if;

  return new;
end;
$$;

create trigger guard_events_write
  before insert or update on public.events
  for each row execute function public.guard_events_write();

-- 트리거 함수는 직접 호출할 수 없게 실행 권한 회수
revoke execute on function public.guard_events_write() from public, anon, authenticated;
