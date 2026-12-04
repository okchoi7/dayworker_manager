-- Task 023: service_role 권한 명시
--
-- 새 Supabase 프로젝트는 public 스키마의 새 객체에 service_role 읽기/쓰기와 함수 실행 권한을 자동으로 주지 않는다.
-- 앞선 마이그레이션은 자동 부여를 전제하므로 서버 로직(근로자 제출, 계정 관리 등)이 쓰는 권한을 명시한다.
-- anon, authenticated 권한은 앞선 마이그레이션에서 명시적으로 관리하므로 바꾸지 않는다.

grant select, insert, update, delete on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- 이후 마이그레이션에서 만드는 객체
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
alter default privileges for role postgres in schema public
  grant usage, select, update on sequences to service_role;
