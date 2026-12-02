-- Task 003-2a: RLS 헬퍼 함수
-- 역할은 app_metadata(사용자가 수정 불가)에서만 읽는다. user_metadata는 사용하지 않는다.

create or replace function public.app_role()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select (select auth.jwt()) -> 'app_metadata' ->> 'role'
$$;

-- JWT 역할이 roles에 포함되고, profiles에서 활성 계정인 경우에만 true.
-- profiles 조회가 RLS를 타지 않도록 security definer 사용.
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
    )
$$;

revoke execute on function public.app_role() from public, anon;
revoke execute on function public.has_role(text[]) from public, anon;
grant execute on function public.app_role() to authenticated;
grant execute on function public.has_role(text[]) to authenticated;
