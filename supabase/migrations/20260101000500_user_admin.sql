-- Task 006-1: 사용자 권한 관리
--
-- 1) has_role()은 JWT 역할과 profiles.role 이 일치할 때만 true (강등/변경이 기존 토큰에도 즉시 반영)
-- 2) profiles 쓰기는 서버(service role) 전용. 직원 JWT 의 직접 INSERT/UPDATE/DELETE 제거
-- 3) 계정 등록/변경은 아래 두 함수로만 수행: 잠금, 호출자 확인, 마지막 admin 보호, 감사 로그를 한 트랜잭션으로 처리
--    오류 메시지는 코드 문구만 사용(개인정보 없음):
--    ACTOR_NOT_ADMIN, USER_NOT_FOUND, LAST_ADMIN, SELF_CHANGE, INVALID_NAME

create or replace function public.has_role(variadic roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role' = any (roles), false)
    and exists (
      select 1
      from public.profiles p
      where p.user_id = (select auth.uid())
        and p.is_active = true
        and p.role = (select auth.jwt()) -> 'app_metadata' ->> 'role'
    )
$$;

drop policy profiles_insert_admin on public.profiles;
drop policy profiles_update_admin on public.profiles;
drop policy profiles_delete_admin on public.profiles;
revoke insert, update, delete on table public.profiles from authenticated;

-- p_actor 는 서버가 검증한 세션의 사용자 id 를 넘긴다.
create function public.admin_create_profile(
  p_actor uuid,
  p_user_id uuid,
  p_name text,
  p_role text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('public.profiles.admin', 0));

  if not exists (
    select 1 from public.profiles
    where user_id = p_actor and role = 'admin' and is_active
  ) then
    raise exception 'ACTOR_NOT_ADMIN';
  end if;

  if coalesce(btrim(p_name), '') = '' then
    raise exception 'INVALID_NAME';
  end if;

  insert into public.profiles (user_id, name, role)
  values (p_user_id, btrim(p_name), p_role);

  insert into public.audit_logs (actor_id, action, target_table, target_id, meta)
  values (p_actor, 'user.create', 'profiles', p_user_id, jsonb_build_object('role', p_role));
end
$$;

-- audit_logs.target_id 에는 profiles.id 가 아니라 대상의 auth user id 를 기록한다.
create function public.admin_update_user(
  p_actor uuid,
  p_user_id uuid,
  p_name text,
  p_role text,
  p_is_active boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.profiles%rowtype;
begin
  -- 두 admin 이 동시에 서로를 강등하는 경우를 직렬화한다.
  perform pg_advisory_xact_lock(hashtextextended('public.profiles.admin', 0));

  if not exists (
    select 1 from public.profiles
    where user_id = p_actor and role = 'admin' and is_active
  ) then
    raise exception 'ACTOR_NOT_ADMIN';
  end if;

  select * into v_old from public.profiles where user_id = p_user_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND';
  end if;

  if coalesce(btrim(p_name), '') = '' then
    raise exception 'INVALID_NAME';
  end if;

  if v_old.role = 'admin' and v_old.is_active
     and (p_role is distinct from 'admin' or p_is_active is not true)
     and not exists (
       select 1 from public.profiles
       where role = 'admin' and is_active and user_id <> p_user_id
     ) then
    raise exception 'LAST_ADMIN';
  end if;

  if p_actor = p_user_id
     and (p_role is distinct from v_old.role or p_is_active is distinct from v_old.is_active) then
    raise exception 'SELF_CHANGE';
  end if;

  update public.profiles
  set name = btrim(p_name), role = p_role, is_active = p_is_active
  where user_id = p_user_id;

  if p_role is distinct from v_old.role then
    insert into public.audit_logs (actor_id, action, target_table, target_id, meta)
    values (p_actor, 'user.role_change', 'profiles', p_user_id,
            jsonb_build_object('from', v_old.role, 'to', p_role));
  end if;

  if p_is_active is distinct from v_old.is_active then
    insert into public.audit_logs (actor_id, action, target_table, target_id, meta)
    values (p_actor, case when p_is_active then 'user.activate' else 'user.deactivate' end,
            'profiles', p_user_id, '{}'::jsonb);
  end if;
end
$$;

-- Supabase 기본 권한이 anon/authenticated 에 EXECUTE 를 주므로 명시적으로 회수한다.
revoke execute on function public.admin_create_profile(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.admin_update_user(uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_create_profile(uuid, uuid, text, text) to service_role;
grant execute on function public.admin_update_user(uuid, uuid, text, text, boolean) to service_role;
