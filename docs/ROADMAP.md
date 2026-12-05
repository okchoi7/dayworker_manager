# 연회장 일용직 관리 시스템 개발 로드맵

행사장 QR 한 번으로 일용직의 신상 수집, 개인정보 동의, 전자 근로계약을 끝내고, 근무시간 입력부터 급여 계산, 재경 지급 엑셀 생성까지 수작업 없이 연결한다.

## 개요

연회장 일용직 관리 시스템은 호텔 식음료팀 연회/인사/재경/관리자 직원과 QR로 접속하는 일용직 근로자를 위한 모바일 우선 업무 시스템으로, 다음 기능을 제공합니다.

- **QR 기반 근로자 플로우 (F001~F004)**: 행사별 QR 발급, 인적사항 입력, 개인정보 동의, 전자 근로계약 서명
- **근무시간 및 급여 처리 (F005~F007)**: 실근무시간 입력, 주 단위 급여 자동 계산, 마감 및 마감 취소
- **지급 및 통지 (F008, F009)**: 마감 주차 지급 정보 조회와 엑셀 다운로드, 급여명세서 카카오톡 발송
- **보안 및 운영 (F010~F015)**: 직원 인증, 역할별 권한, 코드 관리, 주민번호/계좌 암호화, 감사 로그, 계약서 PDF

## 기술 스택 및 전제

- Next.js 16(App Router, `proxy.ts`, `cacheComponents`) + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui(base-vega, Base UI, `render` prop) + Supabase(Auth, PostgreSQL+RLS, Storage)
- 추가 도입 예정(설치 시 버전 확인): React Hook Form + Zod, signature_pad, qrcode, exceljs, PDF 생성 라이브러리
- 루트에 `app/`, `components/`, `lib/` 구조 사용(`src` 없음), import alias `@/*`
- 현재 테스트 프레임워크 없음. Task 004에서 도입 여부를 결정하고, 모든 E2E 검증은 Playwright MCP로 수행
- 근로자 제출은 service role 키를 쓰는 서버 측 로직(Server Action)에서만 처리하며 직원 인증 흐름과 분리
- `cacheComponents` 때문에 쿠키/세션을 읽는 컴포넌트는 `<Suspense>` 안에 배치

## 개발 워크플로우

1. **작업 계획**
   - 기존 코드베이스를 학습하고 현재 상태를 파악
   - 새로운 작업을 포함하도록 `ROADMAP.md` 업데이트
   - 우선순위 작업은 마지막 완료된 작업 다음에 삽입

2. **작업 생성**
   - 고수준 명세서, 관련 파일, 수락 기준, 구현 단계 포함
   - API/비즈니스 로직 작업에는 "## 테스트 체크리스트" 섹션 필수 포함 (Playwright MCP 시나리오 작성)
   - 새 작업은 빈 체크박스로 작성하고, 완료된 작업만 체크 및 변경 사항 요약을 남김

3. **작업 구현**
   - 작업 파일의 명세서를 따르고 API 연동/비즈니스 로직은 Playwright MCP로 테스트 수행
   - 각 단계 후 진행 상황 업데이트, 테스트 통과 확인 후 다음 단계로 진행
   - 각 단계 완료 후 중단하고 추가 지시를 기다림

4. **로드맵 업데이트**
   - 완료된 Task는 `✅`, 완료된 Phase 제목에도 `✅` 표시

### 상태 표시 규칙

- Phase/Task 제목의 `✅`: 완료, `- 우선순위`: 즉시 착수 대상, 표시 없음: 대기
- 세부 항목은 `- [ ]`(미완료), `- [x]`(완료)
- `[U-xx 의존]`: 해당 미결정 사항이 확정되지 않았음을 뜻하며, 명시한 임시 가정으로 진행

## 미결정 사항(U-번호) 대응 요약

| ID | 영향 Task | 임시 가정으로 진행하는 방식 | 확정 시 변경 범위 |
|---|---|---|---|
| U-01 | 003, 007 | 연회=002,003 / 인사=004,006 / 재경=005 / ADMIN=전체. 권한 매핑을 `lib/auth/permissions.ts` 한 곳에 상수로 둠 | 매핑 상수 수정, RLS 정책 재검토 |
| U-02 | 017, 018 | 월~일, 주 시작일(월요일)을 키로 사용. 주차 계산을 `lib/payroll/week.ts` 단일 함수로 격리 | 함수 수정, 표시 라벨만 영향 |
| U-03 | 013, 015 | 계약서 표시 시간은 법정 최소 휴게(8시간 이상 60분, 미만 30분) 차감, 급여는 담당자 입력 휴게시간 기준 | 계약서 시간 계산 함수 |
| U-04 | 017 | 연장=일 8시간 초과, 야간=22~06시, 기본급=실근로시간-연장시간, 야간과 연장 중복 가산, 원 단위 절삭은 항목별 마지막에 수행. 계산 로직을 순수 함수로 분리하고 가정을 단위 테스트에 고정 | 계산 함수와 테스트 케이스 수정 |
| U-05 | 017 | 주 15시간 이상이면 무조건 기본급/5 지급. 판정 함수 분리 | 판정 함수 |
| U-06 | 017 | 고용보험만 자동, 소득세 등은 예수금 수기 입력 | MVP 이후 범위 |
| U-07 | 025 | P1. 발송 어댑터 인터페이스와 Mock 구현으로 UI/상태 흐름 완성, 실제 업체 연동은 업체 확정 후 | 어댑터 구현체 교체 |
| U-08 | 015, 016 | 행사 종료(closed) 후에만 근무시간 입력 허용, 계약서 재작성 안 함 | 입력 허용 조건 한 줄 |
| U-09 | 009, 021 | 입금계좌표시내용과 사업주 정보를 코드 관리의 고정 설정값(`app_settings`)으로 관리 | 설정값만 수정 |
| U-10 | 021 | 엑셀 암호 없음, 다운로드 로그만 기록 | 파일 생성 후처리 추가 |
| U-11 | 004, 012, 013 | 동의서 항목(가~라)은 placeholder 문구로 시드, 3년 보관 가정, 법무 검토 전 운영 반영 금지 | 동의서/계약서 템플릿 데이터 교체(버전 추가) |
| U-12 | 011, 013 | 근무일 단위 건별 계약, 정보는 매번 입력하고 주민번호 해시로 worker 통합 | 근로자 upsert 로직 |
| U-13 | 019 | 마감 취소 사유 필수, 지급/발송 이력 유지 후 경고 표시 | 경고 문구 및 조건 |

## 개발 단계

### Phase 1: 애플리케이션 골격 및 기반 구축

**목표**: 전체 라우트와 빈 페이지, 공통 레이아웃, 타입, DB 스키마/RLS, 인증/권한 기반을 먼저 완성해 이후 Phase가 병렬로 진행될 수 있게 한다.

- **Task 001: 프로젝트 구조, 의존성, 라우팅 골격 구성** ✅ (F010, 전체 페이지)
  - [x] `.env.local` 설정 확인, 추가 환경변수 정의(`PII_ENCRYPTION_KEY`, `RRN_HMAC_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)와 `.env.example` 작성
  - [x] React Hook Form, Zod, signature_pad, qrcode, exceljs 설치(버전 확인 후)
  - [x] 직원용 라우트 빈 페이지 생성: `app/(staff)/events`, `work-hours`, `payroll`, `payments`, `statements`, `admin/users`, `admin/codes`, `admin/audit-logs`
  - [x] 근로자용 라우트 빈 페이지 생성: `app/w/[token]/`(info, consent, contract, done)
  - [x] 직원 공통 레이아웃(역할별 사이드 내비게이션 골격), 근로자 모바일 레이아웃 골격
  - [x] `lib/supabase/proxy.ts` 공개 조건에 `/w/*` 추가, 나머지는 기본 보호 유지
  - [x] 완료 기준: `npm run build`, `npx tsc --noEmit`, `npm run lint` 통과, 모든 라우트가 빈 화면으로 접근 가능
  - 변경 요약: `.env.example`(서버 전용 키 3종 포함) 추가, RHF/Zod/@hookform/resolvers/signature_pad/qrcode/exceljs 설치, `lib/auth/permissions.ts`(역할-메뉴 상수), `components/staff/sidebar-nav.tsx`, 직원/근로자 레이아웃과 빈 라우트 13개, proxy에 `/w`, `/w/*` 공개 추가(`/work-hours`가 열리지 않도록 정확 매칭). 직원 내비는 아직 역할 필터 없이 전체 노출(Task 005에서 적용)
  - 후속 확인: `.env.local`에 `SUPABASE_SERVICE_ROLE_KEY`, `PII_ENCRYPTION_KEY`, `RRN_HMAC_KEY` 값 입력 필요(Task 004 전까지)

- **Task 002: 타입 정의 및 도메인 상수 설계** ✅
  - [x] 역할(`admin/banquet/hr/finance`), 프로그램 ID(000~006), 상태 enum(events, shifts, payroll_weeks, message_logs) 타입/상수
  - [x] PRD 9장 기반 테이블 Row/Insert 타입, Supabase 생성 타입(`generate_typescript_types`) 연동 준비
  - [x] Zod 스키마 초안(근로자 입력, 동의, 근무시간, 급여 수정)
  - [x] 공통 Server Action 응답 타입(`ActionResult<T>`)과 에러 코드 정의
  - [x] 완료 기준: 타입 파일만으로 모든 페이지 골격이 타입 에러 없이 컴파일
  - 변경 요약: `lib/domain/{roles,status,index}.ts`(역할/프로그램 ID/상태 상수, 행사 상태 전환표), `lib/types/database.ts`(17개 테이블 Row/Insert/Update 수기 타입), `lib/validation/{worker-input,consent,shift-hours,payroll-edit}.ts`(Zod v4), `lib/actions/result.ts`(`ActionResult`, `ok`/`fail`). `permissions.ts`는 `Role`을 domain에서 가져오도록 변경하고 코드 관리 프로그램 ID를 001로 정정. shift 상태명은 `calculated`로 통일(PRD 7장의 `paid_calc` 대신)

- **Task 003: 데이터베이스 스키마, RLS, 시드 마이그레이션** ✅ (F010~F013) [U-01, U-09, U-11 의존]
  - [x] PRD 9장 전체 테이블 마이그레이션(profiles, wage_rates, insurance_rates, banks, public_holidays, events, workers, consent_templates, consents, contract_templates, contracts, shifts, payroll_weeks, payroll_items, audit_logs, message_logs, app_settings)
  - [x] 모든 테이블 RLS 활성화, 직원 역할 판별은 JWT `app_metadata.role`(Auth 훅 또는 관리자 전용 변경) 사용
  - [x] 역할별 정책: 재경은 `closed` 주차 지급 정보만 조회, 마감된 `payroll_items` UPDATE 금지, 마감 취소는 admin만
  - [x] 비공개 Storage 버킷(서명 이미지, 계약서 PDF) 및 접근 정책
  - [x] 시드: 시급 10,900원, 고용보험 0.9%, 주요 은행, 동의서/계약서 템플릿 v1(placeholder)
  - [x] `get_advisors`로 보안/성능 점검, 권한 매핑 상수는 U-01 가정대로 `lib/auth/permissions.ts`에 구현
  - [x] 완료 기준: 역할별 계정으로 허용/차단 쿼리 검증 통과(약 330건), advisor 경고는 아래 의도된 항목만 남음
  - 변경 요약: `supabase/migrations/20260101000000~000400`(schema, rls_helpers, rls_policies, payroll_guards, storage_seed) 원격 적용. 17개 테이블, 정책 58개, `public.app_role()/has_role()`(is_active 반영), 마감 불변성 트리거(`private` 스키마 헬퍼 포함), 비공개 버킷 `signatures`/`contract-pdfs`, 시드(시급 10,900/요율 0.9%/은행 22개/동의서·계약서 v1/app_settings). `workers`의 `rrn_enc`/`account_enc`/`rrn_hash`는 직원 역할에 컬럼 권한 없음(서버 전용 복호화)
  - 남은 advisor 항목(의도된 설계): `has_role` authenticated 실행 권한, `multiple_permissive_policies` 4건, 미사용 인덱스(신규 DB)
  - 후속 확인: Supabase 대시보드에서 유출 비밀번호 보호 활성화(플랜 조건 확인), Exposed schemas에 `private` 미포함 확인, 운영 전 은행 코드 대조와 `app_settings` 사업주 정보 입력(U-09), 동의서/계약서 실제 문구 교체(U-11)
  - 후속 제약(Task 010/011/019 구현 시 주의): `shifts`는 같은 상태 유지 UPDATE도 거부됨, 마감 취소는 admin JWT 클라이언트로만 가능하며 주차를 `draft`로 바꾼 뒤 `shifts`를 되돌려야 함, 사용자 역할은 `app_metadata.role`에 설정해야 함(Task 006)
  - 타입: `generate_typescript_types` 결과와 `lib/types/database.ts`의 컬럼명/널 여부 일치 확인. 수기 타입은 역할/상태 유니온을 유지하기 위해 교체하지 않음

- **Task 004: 공통 보안 모듈 및 테스트 기반 구축** ✅ (F013, F014) [U-11 의존]
  - [x] AES-256-GCM 암호화/복호화 유틸(서버 전용), HMAC 해시 유틸(키 분리)
  - [x] 마스킹 유틸(주민번호 `000000-*******`, 계좌번호, 연락처)
  - [x] 복호화 진입점 함수: 호출 시 `audit_logs`에 기록(원문 미기록), 로그/에러에 개인정보 출력 금지
  - [x] 감사 로그 기록 헬퍼(`logAudit`)와 service role 클라이언트(서버 전용) 분리
  - [x] 순수 함수 단위 테스트용 러너(예: Vitest) 도입 여부 결정 및 설정(급여 계산, 암호화, 주민번호 검증에 사용)
  - [x] 완료 기준: 암호화 라운드트립, 변조 탐지, 해시 동일성 테스트 통과
  - 변경 요약: `lib/security/{keys,crypto,hash,rrn,mask,decrypt}.ts`(AES-256-GCM `v1:iv:tag:ct`+용도별 AAD, HMAC 키 분리·동일 키 거부, 주민번호 체크섬 `RRN_STRICT_CHECKSUM`), `lib/supabase/service.ts`, `lib/audit/log.ts`(meta 민감 키 차단), `lib/domain/audit.ts`, Vitest 도입(`npm test`, 20건). 복호화 진입점은 감사 로그 실패 시 복호화하지 않음(fail-closed). `Database` 타입에 `Relationships/Views/Functions` 추가. 주민번호 Zod 스키마에 체크섬 연결
  - 후속 확인: `.env.local`에 키 3종 입력 필요, 클라이언트에서 `lib/security/*` import 시 빌드 실패하는 것은 Task 011에서 확인함

**Phase 1 완료 기준**: 전체 라우트/레이아웃/타입/스키마/RLS/보안 유틸이 갖춰지고 빌드, 타입 체크, 린트가 통과한다.

---

### Phase 2: 직원 인증 및 관리자 기능 ✅

**목표**: 직원이 로그인해 역할별 메뉴에 접근하고, 관리자가 계정과 기준 코드를 관리할 수 있다. 이후 모든 급여 계산의 기준 데이터가 여기서 확정된다.

- **Task 005: 직원 로그인과 역할 기반 접근 제어** ✅ (F010, F011) [U-01 의존]
  - [x] 이메일/비밀번호 로그인, 실패 메시지, 로그아웃(기존 스타터 컴포넌트 활용, 회원가입 UI 제거)
  - [x] 로그인 후 역할별 첫 화면 리디렉션(연회: 행사 관리, 인사: 급여 계산, 재경: 지급 정보 조회, 관리자: 사용자 권한 관리)
  - [x] 서버 측 접근 가드(`requireRole`): `auth.getClaims()` 기반, 권한 없는 접근 시 403 안내
  - [x] 역할별 내비게이션 메뉴 노출(ADMIN은 전체), 비활성(`is_active=false`) 계정 차단
  - [x] Playwright MCP: 4개 역할 로그인 후 첫 화면, 타 역할 URL 직접 접근 차단, 비로그인 리디렉션 검증
  - [x] 완료 기준: 역할별 접근 매트릭스(PRD 3장)가 UI와 RLS 양쪽에서 일치
  - 변경 요약: `lib/auth/{session,guards}.ts`(`getStaffSession` React.cache, `requireRole`: 비로그인 `/auth/login`, 비활성/역할 없음 `/auth/signout` 경유 `/auth/login?error=inactive`, 역할 불일치 null 반환 후 `components/auth/forbidden.tsx` 렌더), `permissions.ts`에 `ROLE_HOME`/`canAccess` 추가(+Vitest 전 역할x전 경로), `app/auth/signout/route.ts`, 로그인 폼 한국어화(실패 메시지 통일, 가입 링크 제거, 성공 시 `/` 이동), `app/page.tsx`를 역할별 리디렉션으로 교체, `(staff)/layout.tsx`는 세션 기반 메뉴 필터와 이름/역할 표시(Suspense), 각 페이지에 `requireRole` 적용. 스타터 가입 라우트, `app/protected`, hero/tutorial/deploy-button/로고 컴포넌트 삭제. proxy는 변경 없음
  - 검증: tsc, lint, build, vitest 통과. Playwright로 4개 역할 첫 화면/메뉴/타 역할 URL 403, 비로그인 리디렉션, 비활성 차단, 오류 메시지 확인 후 테스트 계정 전부 삭제
  - 후속 확인: `.env.local`의 Supabase URL(rloxhm...)과 `.mcp.json`의 project_ref(dvnqzn...)가 서로 다른 프로젝트이므로 어느 쪽이 실제 대상인지 확인 필요(검증은 MCP 프로젝트에 환경변수 덮어쓰기로 수행). 권한 없음 화면은 HTTP 200으로 렌더됨(`forbidden()` 미사용). 첫 관리자 계정은 Task 006 전까지 수동 생성 필요(`app_metadata.role`+`profiles` 행)

- **Task 006: 사용자 권한 관리 페이지** ✅ (F011, F014)
  - [x] 사용자 목록(이름, 이메일, 역할, 상태), 역할별 접근 가능 프로그램 표시
  - [x] 사용자 초대/등록(service role의 Auth Admin API, 서버 전용), 역할 지정은 `app_metadata.role`과 `profiles` 동기화
  - [x] 계정 비활성화, 권한 변경 시 `audit_logs` 기록
  - [x] 마지막 ADMIN 비활성화/강등 방지
  - [x] Playwright MCP: 사용자 등록 → 역할 변경 → 비활성화 → 로그인 차단 플로우
  - [x] 완료 기준: ADMIN 외에는 접근 불가, 변경 이력이 감사 로그에 남음
  - 변경 요약: `supabase/migrations/20260101000500_user_admin.sql`(`has_role`이 JWT와 `profiles.role` 일치 확인, `admin_create_profile`/`admin_update_user`, `profiles` 직접 쓰기 제거), `lib/users/service.ts`, `app/(staff)/admin/users/{page,actions}`, `components/staff/users/*`. 초대 메일 대신 임시 비밀번호로 직접 등록, 본인 역할 변경/비활성화 차단, 재활성화 포함
  - 검증됨: tsc, lint, build, vitest 78건, 롤백 SQL(마지막 ADMIN, 직접 쓰기 거부, 감사 로그), Playwright(비로그인 리디렉션, 비관리자 403, 로그인 중 역할 변경/비활성화 즉시 차단, 직접 API 403). 역할 변경과 비활성화는 DB 함수를 SQL로 호출해 확인
  - UI 검증(2026-12-03, Task 022): 목록, 등록, 중복 이메일 거부, 역할 변경, 비활성화(기존 세션과 로그인 차단), 재활성화, 두 ADMIN의 동시 상호 비활성화(1건만 성공), 감사 로그 확인
  - 후속 확인: 운영 전 첫 관리자 계정 생성(`app_metadata.role`+`profiles` 행). 역할이 바뀐 사용자의 기존 세션에는 '사용할 수 없는 계정입니다'로 안내됨. 비활성화 직후 성공 문구가 상태 배지보다 먼저 보임

- **Task 007: 코드 관리 페이지** ✅ (F012) [U-09 의존]
  - [x] 시급(적용 시작일, 이력 유지), 고용보험 요율(적용 시작일, 이력 유지) 등록/조회
  - [x] 은행 코드 등록/수정/비활성화, 법정공휴일 등록/삭제
  - [x] 사업주 정보(회사명, 대표자, 주소), 입금계좌표시내용 고정 설정값 관리(U-09 가정)
  - [x] 기준일 기준 적용값 조회 함수(`getWageRateAt`, `getInsuranceRateAt`), 마감된 주차 소급 적용 금지
  - [x] Playwright MCP: 시급 변경 이력 생성, 적용일 이전/이후 조회값 검증
  - [x] 완료 기준: 급여 계산이 사용할 기준값 조회 API가 날짜별로 올바른 값을 반환
  - 변경 요약: `supabase/migrations/20260101000600_code_admin.sql`(마감 기간 소급 차단, 기준 요율 보호, 은행 코드 불변/삭제 금지, 코드 변경 감사 로그 `code.change`), `lib/codes/{rates,queries,service}.ts`, `lib/validation/code.ts`, `lib/auth/admin-action.ts`, `app/(staff)/admin/codes/{page,actions}`, `components/staff/codes/*`. 시급/요율은 수정 없이 마감 기간 이후 행만 삭제 후 재등록. 로그인 사용자 클라이언트(RLS)를 사용해 service role 키가 필요 없음
  - 검증: tsc, lint, build, vitest 127건, 롤백 SQL 34개 시나리오. Playwright(MCP 프로젝트에 환경변수를 덮어쓴 프로덕션 빌드)로 적용일 전날/당일 조회값, 등록/삭제 후 목록 갱신, 중복 거부, 마감 기간 잠금, hr 403, 비로그인 리디렉션 확인. 테스트 데이터와 임시 계정은 삭제(감사 로그는 남음)
  - 후속 확인: 입금계좌표시내용 20자 제한은 임시값이므로 이체 양식 확인. Task 017에서 주중 시급 변경 시 적용 기준일 결정(`payroll_items.applied_wage`는 주당 1개), 고용보험 절삭은 부동소수 오차를 피해 정수 연산 사용. Task 019에서 마감 처리와 요율 등록의 동시 실행, 마감자 계정 삭제가 마감 가드에 막히는지 확인
  - 알려진 문제(기존): 직원 라우트 전체에서 Supabase 세션 로딩의 `Date.now()` prerender 오류가 `next start` 서버 로그에 반복 출력됨(화면 동작에는 영향 없음)

**Phase 2 완료 기준**: 관리자가 직원과 기준 코드를 등록할 수 있고, 각 역할이 자기 메뉴만 사용할 수 있다.

---

### Phase 3: 행사 관리 및 QR 발급 ✅

**목표**: 연회 담당자가 행사를 등록하고 QR을 발급/오픈/종료할 수 있다.

- **Task 008: 행사 등록, 수정, 상태 관리** ✅ (F001)
  - [x] 행사 목록(일자, 상태, 제출 인원 수), 등록/수정(행사명, 일자, 근무장소, 업무, 예상 인원; 기본값 호텔식음료팀 연회장/홀서빙)
  - [x] 상태 전환 draft → open → closed, closed → open 재오픈 허용, 전환 규칙을 서버에서 검증
  - [x] 추측 불가한 `qr_token` 생성(충분한 엔트로피의 랜덤값)
  - [x] 연회 담당자/ADMIN만 접근, 행사 선택 시 근무시간 입력 페이지로 이동
  - [x] Playwright MCP: 행사 등록 → 오픈 → 종료 → 재오픈, 잘못된 상태 전환 거부
  - [x] 완료 기준: 상태 흐름(PRD 7장)대로만 전환되고 권한 없는 역할은 접근 불가
  - 확정한 가정: 제출 건(`pending` 제외)이 있는 행사는 일자/근무장소/업무 수정 불가. 행사 삭제 화면은 만들지 않음(RLS의 삭제 권한은 유지)
  - 변경 요약: `supabase/migrations/20260101000700_event_guards.sql`(dvnqzn 적용: 생성은 `draft`만, 상태 전환 제한, 제출 후 수정 잠금, `created_by` 고정, `qr_token` 형식), `lib/validation/event.ts`, `lib/events/{token,service,queries}.ts`, `app/(staff)/events/{page,actions}`, `events/new`, `events/[id]/edit`, `components/staff/events/*`, `requireActor(...roles)` 추가, `useRowAction`을 `components/staff/row-action.tsx`로 분리
  - 검증: tsc, lint, build, vitest 172건, 롤백 SQL 28개 시나리오. Playwright(dvnqzn 설정의 프로덕션 빌드)로 등록/수정/오픈/종료/재오픈, 낡은 화면의 충돌 안내, 제출 인원과 수정 잠금, 근무시간 입력 이동, hr 403, 비로그인 리디렉션, 직접 REST 호출 거부, 코드 관리 행 버튼 확인. 임시 계정과 데이터는 삭제 확인(감사 로그는 남음)
  - 후속 확인: 일자 수정과 근로자 제출이 동시에 일어나는 경우는 트리거가 막지 못하므로 Task 013의 제출 처리에서 행사 행을 잠그고 근무일을 재확인
  - 알려진 사항: 없는 행사의 수정 주소는 404 화면을 보여 주지만 스트리밍 때문에 HTTP 상태는 200. `.env.local`이 dvnqzn과 다른 프로젝트를 가리키는 문제는 그대로이며 대상 통일 필요

- **Task 009: QR 코드 생성 및 출력** ✅ (F001) [U-09 의존]
  - [x] 행사별 QR(`/w/{token}`) 생성, 화면 표시, 이미지(PNG) 저장, 인쇄용 레이아웃
  - [x] QR 종료 시 즉시 무효화(토큰 검증이 행사 상태를 매번 조회)
  - [x] 토큰 재발급(유출 대응) 기능
  - [x] 완료 기준: 발급한 QR을 모바일 뷰포트에서 열면 근로자 입력 진입 화면이 표시
  - 변경 요약: `lib/events/{qr,public}.ts`, `app/(staff)/events/[id]/qr`, `components/staff/events/event-qr-{view,actions}.tsx`, `app/w/[token]/{page,layout}.tsx`, `supabase/migrations/20260101000800_event_qr_audit.sql`(dvnqzn 적용, 재발급 감사 로그 `event.qr_reissue`), 환경변수 `APP_BASE_URL` 추가
  - 검증됨: tsc, lint, build, vitest 196건, 롤백 SQL. Playwright(dvnqzn 공개 설정의 프로덕션 빌드)로 QR 표시, PNG 저장(1024px), 인쇄 1페이지, 재발급/취소/낡은 화면 충돌, 상태별 안내, hr 403, 비로그인 리디렉션, 감사 로그(토큰 미기록). 임시 계정과 행사는 삭제(감사 로그는 남음)
  - 근로자 화면 검증: service role 키 설정 후 모바일 뷰포트에서 미오픈/오픈/종료/재오픈, 신청 시작 이동, 재발급 전 주소 무효, 임의 토큰, QR 이미지와 접속 주소 일치, 클라이언트 번들에 service role 키 없음을 확인
  - 후속 확인: 휴대폰 실기기 스캔은 미확인(운영 전 `APP_BASE_URL`을 배포 주소로 설정하고 확인). `.env.local`은 dvnqzn으로 통일됨(Task 006의 남은 UI 검증 가능). `PII_ENCRYPTION_KEY`, `RRN_HMAC_KEY`는 Task 011 전까지 입력 필요
  - 확정한 가정: 근무일 일치, 제출 세션, 횟수 제한은 Task 010. QR은 모든 상태에서 표시(미리 인쇄 가능)

**Phase 3 완료 기준**: 행사 등록부터 QR 오픈/종료까지 동작하고, QR 진입 URL이 생성된다.

---

### Phase 4: 근로자 QR 제출 플로우 ✅

**목표**: 비로그인 근로자가 모바일에서 정보 입력, 동의, 계약 서명, 제출 완료까지 끝낸다. 보안 요구사항(암호화, 중복 방지, 남용 방지)을 이 Phase에서 충족한다.

- **Task 010: QR 토큰 검증 및 제출 세션 관리** ✅ (F002)
  - [x] 서버 측 토큰 검증: 행사 존재, `open` 상태, 행사일과 근무일 일치, 아니면 안내 화면(종료/미오픈/날짜 불일치)
  - [x] 제출 세션 토큰 발급(서명 쿠키), 단계 건너뛰기 방지
  - [x] IP 기준 제출 횟수 제한, 만료된 `pending` 건 폐기 로직(일정 시간 후)
  - [x] Playwright MCP: 잘못된 토큰, 종료된 행사, 날짜 불일치, 제출 횟수 초과 시나리오
  - [x] 완료 기준: service role 접근이 해당 서버 로직에만 한정되고 직접 테이블 접근은 RLS로 차단
  - 설계 변경: `shifts`는 근로자와 근무시간이 필수라 세션 발급 시점에 `pending` 건을 만들 수 없다. 세션은 서명 쿠키 `{eid, sid, shiftId?, exp}`이고, 단계는 쿠키가 아니라 DB(근무 건 상태, 동의 기록)로 판정한다
  - 확정한 가정: 근무일은 한국 시간 오늘 = 행사일(세션 발급 때만 확인), 세션 60분, `pending` 폐기 2시간, 횟수 제한은 행사+IP당 10분 고정 구간에 100회, 제출을 마친 세션은 재사용하지 않고 새로 발급
  - 변경 요약: `supabase/migrations/20260101000900_submit_session.sql`(횟수 제한 테이블과 함수, 폐기 함수), `20260101001000_pending_purge_closed_week.sql`(마감 주차의 `pending` 건 삭제 허용), `lib/submission/*`, `app/w/[token]/actions.ts`, 4개 단계 화면 가드(`components/worker/*`), `lib/events/public.ts`에 `date_mismatch`, 환경변수 `SUBMIT_SESSION_SECRET` 추가
  - 검증: tsc, lint, build, vitest(service role 사용처 고정 테스트 포함), 롤백 SQL, `anon` 키의 테이블/함수/서명 파일 접근 거부. Playwright(dvnqzn 설정의 프로덕션 빌드, 모바일 뷰포트)로 상태별 안내, 쿠키 속성, 건너뛰기 차단, 세션 재사용, 쿠키 변조, 진행 중 행사 종료, 횟수 초과, 만료 건 폐기(DB와 Storage), 폐기 후 재시작 확인. 근무 건이 있는 단계는 SQL 시드와 직접 서명한 쿠키로 확인
  - 후속 확인(Task 011): 제출 Action에서 `requireSubmitSession(token, "info")`를 먼저 호출하고 근무 건 생성 후 `advanceSubmitSession`으로 연결(실제 화면에서는 미검증). `guard_shifts_update`가 `pending` -> `pending` UPDATE를 거부하므로 뒤로 가기 후 수정은 삭제 후 재생성하거나 가드를 변경. 만료된 세션이 남긴 `pending` 건은 `unique(event_id, worker_id)`에 걸리므로 교체 처리 필요. `workDate`는 행사일과 일치해야 함. 제출 시점에도 횟수 제한을 적용할지 결정 (모두 Task 011에서 반영)
  - 후속 확인(그 외): Task 014에서 제출 후 새 신청을 시작하면 앞사람의 완료 화면을 다시 열 수 없음을 고려. 배포 환경에 `SUBMIT_SESSION_SECRET` 등록, IP는 `x-forwarded-for`를 덮어쓰는 프록시(Vercel 등) 뒤에서만 신뢰. 운영 빌드 쿠키는 HTTPS 전용. 만료 건 폐기는 새 신청이 시작될 때만 실행(정기 실행은 Task 027)

- **Task 011: 근로자 인적사항 입력 페이지** ✅ (F002) [U-12 의존]
  - [x] 모바일 우선 폼: 이름, 연락처(000-0000-0000 자동 포맷), 주민번호(000000-0000000, 체크섬 유효성 검사), 근무일자(행사일 고정, YYYY/MM/DD), 시작/종료시간(30분 단위), 은행 드롭다운(코드 관리 연동), 계좌번호
  - [x] 주민번호/계좌 암호화 저장, 주민번호 HMAC 해시로 `workers` 통합(U-12: 건별 계약, 정보 매번 입력)
  - [x] 동일 근로자 같은 행사 재제출 시 중복 안내 후 차단
  - [x] 입력값 서버 재검증(Zod), 오류 메시지에 개인정보 원문 미포함
  - [x] Playwright MCP(모바일 뷰포트): 정상 입력, 잘못된 주민번호, 30분 단위 외 시간, 중복 제출 차단
  - [x] 완료 기준: DB에 주민번호/계좌 평문이 저장되지 않음을 SQL로 확인
  - 설계 변경: 비로그인 제출이 기존 근로자의 계좌를 바꿀 수 있으므로 바로 upsert하지 않는다. 입력값은 `shift_worker_drafts`에 저장하고(계좌는 암호문), 서명 이력이 있는 근로자의 `workers` 행은 바꾸지 않으며 이름이 다르면 거부한다. 재제출은 `pending` 건을 수정하지 않고 삭제 후 새로 만든다(이전 세션은 만료)
  - 확정한 가정: 예금주는 근로자 이름(입력란 없음), 근무일자는 행사일(읽기 전용), 종료시간이 시작시간보다 이르면 다음 날, 같으면 거부, 제출 횟수는 세션당 10분 10회와 행사+IP당 10분 100회, 주민번호 체크섬은 엄격 검사(`RRN_STRICT_CHECKSUM`)
  - 변경 요약: `supabase/migrations/20260101001100_worker_info_submit.sql`(dvnqzn 적용: 임시 입력값 테이블, `submit_worker_info`), `lib/submission/{info,banks,format,planned-time}.ts`, `lib/validation/worker-input.ts`, `app/w/[token]/actions.ts`(`submitWorkerInfo`), `components/worker/{info-form,info-step}.tsx`, `StepGate`가 세션 정보를 전달, `next.config.ts`에 `logging.serverFunctions: false`
  - 검증: tsc, lint, build, vitest 343건, 롤백 SQL 15개 시나리오. Playwright(360px, 개발 서버와 운영 빌드)로 자동 포맷, 입력 오류, 요청 본문 변조 거부, 뒤로 가기 값 유지와 재제출 교체, 새 세션 초기화, 다른 세션 재제출 시 이전 세션 만료, 중복/이름 불일치/횟수 초과/행사 종료 거부 확인. DB, 서버 로그, 클라이언트 번들에 평문과 서버 키 없음. 임시 행사와 근로자는 삭제
  - 후속 확인(Task 012): 인적사항을 다시 제출하면 근무 건과 동의 기록이 새로 만들어지므로 동의를 다시 받는다. 뒤로 가기 값 유지는 클라이언트 상태뿐이라 새로 고침하면 비워진다(서버는 저장한 개인정보를 돌려주지 않음)
  - 후속 확인(Task 013): 서명 완료와 같은 트랜잭션에서 `shift_worker_drafts`를 `workers`에 반영하고 삭제. 계약서는 draft 값으로 생성. 행사 행을 잠그고 근무일 재확인
  - 알려진 한계: 이름과 주민번호를 모두 아는 사람이 서명까지 마치면 계좌를 바꿀 수 있다(계좌 실명 확인 없음). 서명 이력이 있는 근로자의 이름 정정 화면이 없다. 연락처/주민번호 중간을 고치면 커서가 끝으로 갈 수 있다. 동시 제출 경합은 실행 검증하지 않음

- **Task 012: 개인정보 수집·이용 동의 페이지** ✅ (F003) [U-11 의존]
  - [x] 활성 동의서 버전 조회 및 전문 표시, 항목(가, 나, 다, 라)별 체크, 필수 미동의 시 진행 차단
  - [x] 서명 패드(터치 대응), 서명 이미지를 비공개 Storage에 저장
  - [x] 동의 이력 저장(동의서 버전, 항목별 결과, 일시, IP, user agent, 서명 경로)
  - [x] 이전 버튼으로 입력 페이지 복귀 시 입력값 유지
  - [x] Playwright MCP: 필수 거부 시 차단, 정상 동의 시 계약서 단계 이동, 동의 이력 레코드 검증
  - [x] 완료 기준: 동의서 문구가 바뀌어도 과거 이력이 당시 버전으로 유지
  - 확정한 가정: 활성 동의서는 적용일이 지난 것(한국 시간) 중 가장 높은 버전. 화면에 보여 준 동의서가 활성이 아니게 되면 제출 거부. 이미 동의한 근무 건은 폼 대신 안내를 보여 주며 다시 동의하려면 인적사항을 재제출. 제출 횟수는 세션당 10분 10회와 행사+IP당 10분 100회. "전체 동의"와 동의서 편집 화면은 범위 밖
  - 변경 요약: `supabase/migrations/20260101001200_consent_submit.sql`(dvnqzn 적용: `record_consent`, 동의 이력이 참조하는 동의서의 수정 차단), `lib/submission/{consent,consent-items,signature}.ts`, `app/w/[token]/actions.ts`(`submitConsent`, 성공 시 `refresh()`), `components/worker/{consent-step,consent-form,signature-pad}.tsx`, `lib/validation/consent.ts`, 제출 횟수 제한 상수를 `STEP_RATE_LIMIT_SESSION_MAX`로 변경
  - 검증: tsc, lint, build, vitest 387건, 롤백 SQL. Playwright(모바일 뷰포트, dvnqzn 설정의 운영 빌드)로 필수/서명 누락 차단, 요청 본문 변조 거부, 터치 서명, 이력과 PNG 저장, 이전 후 값 유지, 재방문 안내, 재제출 시 이전 이력과 파일 삭제, 새 버전 추가 시 열린 화면 거부와 기존 이력 유지, 세션 쿠키 삭제/행사 종료 후 제출 거부, 서버 로그와 클라이언트 번들에 개인정보와 키 없음. 임시 데이터는 삭제
  - 알려진 한계: 빈 서명은 화면에서만 차단. 아직 아무도 동의하지 않은 동의서는 수정할 수 있으므로 문구 변경은 새 버전 추가로 할 것. 휴대폰 실기기 터치 서명, 재제출과의 동시 실행 경합, 동의 제출 횟수 초과의 브라우저 확인은 하지 않음(횟수 제한은 단위 테스트)
  - 후속 확인(Task 013): 서명 패드는 `SignatureField` 재사용(성공 후 `refresh()`로 보존된 폼 제거). 재제출/만료 폐기는 `consents`의 서명 파일만 지우므로 계약 서명 파일의 정리 경로를 함께 정할 것

- **Task 013: 전자 근로계약서 생성 및 서명** ✅ (F004) [U-03, U-11, U-12 의존]
  - [x] 계약서 본문 자동 생성(계약기간, 근무장소/업무, 시급 스냅샷, 지급일, 근로시간 자동 계산(U-03 가정), 휴게 안내, 해지 조항, 사업주 정보)
  - [x] "본 양식 제출 시 사업주와 계약을 체결한 것으로 간주" 문구, 서명 패드, 서명 이미지 저장
  - [x] 계약서 스냅샷(`body_snapshot`)과 SHA-256 `body_hash` 저장, shift 상태 `pending → submitted`
  - [x] 근로시간 계산 순수 함수 단위 테스트(30분 단위, 자정 넘김 포함)
  - [x] Playwright MCP: 입력 → 동의 → 서명 → 제출 완료 전체 플로우, 서명 없이 제출 시도 차단
  - [x] 완료 기준: 제출 후 근로자 수정 불가, 해시 재계산 결과가 저장값과 일치
  - 확정한 가정: 휴게는 총 8시간 이상 60분, 미만 30분 차감(U-03). 지급일은 근무주(월~일)의 다음 월요일, 공휴일 보정 없음. 시급은 근무일 기준. 계약서에 주민번호/계좌번호는 넣지 않음. 서명 시점에 `workers` 반영과 이름 일치 재확인
  - 변경 요약: `supabase/migrations/20260101001300_contract_sign.sql`(`sign_contract`, 계약서 수정 차단), `20260101001400_shift_submit_requires_contract.sql`(계약 없는 `pending → submitted` 차단, `SHIFT_CONTRACT_REQUIRED`), 둘 다 dvnqzn 적용. `lib/submission/{work-hours,pay-date,contract-body,contract,signature-storage}.ts`, `lib/validation/contract.ts`, `submitContract` Action, `components/worker/{contract-step,contract-form}.tsx`
  - 검증: tsc, lint, build, vitest 446건, 롤백 SQL. Playwright(360px, dvnqzn 설정의 운영 빌드)로 전체 플로우, 서명 누락 차단, 해시 변조 거부, 화면을 연 뒤 사업주 정보 변경 거부, 이전/다시 이동, 제출 후 뒤로 가기와 직접 접근 차단, 같은 행사 재제출 거부, 행사 종료 후 제출 거부 확인. DB에서 해시 일치, 상태, draft 삭제, 서명 파일, 평문 없음 확인. 서버 로그와 클라이언트 번들에 개인정보와 키 없음. 임시 데이터는 삭제(사업주 정보는 원복, 감사 로그는 남음)
  - 알려진 한계: 휴대폰 실기기 터치 서명(브라우저에서는 마우스로 서명), 동시 서명 경합, 서명 제출 횟수 초과의 브라우저 확인은 하지 않음. 빈 서명은 화면에서만 차단. 저장 직전에 프로세스가 중단되면 참조 없는 서명 파일이 남을 수 있음(Task 027에서 정리 검토)
  - 확정 필요(U-03): 현재 규칙은 30분 근무의 계약 근로시간이 0이 됨. 4시간 미만 휴게 0분 여부를 법무 확인(바꾸면 `work-hours.ts`와 템플릿 휴게 문구를 함께 수정)
  - 후속 확인: 운영 전 코드 관리에서 사업주 정보 입력(현재 `(설정 필요)`가 계약서에 표시됨, U-09), 계약서 문구 교체(U-11). 완료 화면은 제목만 있음(Task 014)

- **Task 014: 제출 완료 페이지** ✅ (F004, F015)
  - [x] 완료 메시지, 접수 번호 표시, 본인 세션에 한한 서명된 계약서 열람
  - [x] 재진입 불가 처리(세션 종료)
  - [x] 계약서 PDF 저장 버튼은 Task 026에서 연결(이 단계는 HTML 열람까지)
  - [x] 완료 기준: 다른 세션/타인이 계약서 URL에 접근 불가
  - 확정한 가정: 서명에 성공하면 세션 만료를 그 시점부터 10분으로 다시 정함. '확인 완료'를 누르면 즉시 삭제. 접수 번호는 근무 건 id 앞 8자리(`XXXX-XXXX`, 저장하지 않음). 계약서 전용 URL은 만들지 않고 완료 화면 안에서 서명 이미지를 data URL로 표시
  - 변경 요약: `lib/submission/receipt.ts`, `completeSubmitSession`/`endSubmitSession`(`session.ts`), `readSignedContract`(`contract.ts`, 본문 해시 불일치 시 표시 안 함), `finishSubmission` Action, `components/worker/{done-step,finish-button}.tsx`, `StepGate`의 단계별 안내 문구. DB 마이그레이션 없음
  - 테스트 체크리스트(Playwright, 360px, dvnqzn 설정의 운영 빌드)
    - [x] 전체 플로우 후 접수 번호가 근무 건 id와 일치, 본문과 서명 이미지 표시, 새로 고침 유지, 쿠키 만료 약 10분, 가로 스크롤 없음
    - [x] 쿠키 없음, 서명 변조, 내용 변조, 다른 행사 주소에서 계약 내용 미노출. 다른 근로자 세션은 자기 계약서만 표시
    - [x] '확인 완료' 후 뒤로 가기, 직접 접속, 새로 고침에서 미노출
    - [x] 같은 브라우저의 다음 사람이 신청을 시작한 뒤 뒤로 가기에서 앞사람 계약서 미노출. 이전 탭의 '확인 완료'는 새 세션을 지우지 않음
    - [x] 행사 종료 후 열람 가능, QR 재발급 후 이전 주소 거부, 만료된 서명 쿠키 거부, 서명 파일이 없을 때 접수 번호 유지와 오류 안내
    - [x] 페이지 응답에 Storage 주소/주민번호/계좌번호 없음, 서버 로그와 클라이언트 번들에 개인정보와 키 없음
  - 검증: tsc, lint, build, vitest 459건, 위 체크리스트. 임시 행사, 근로자, 서명 파일은 삭제(감사 로그는 남음)
  - 미검증: 휴대폰 실기기, 실제 10분 경과(만료 시각을 지난 서명 쿠키로 대신 확인)
  - 알려진 한계: 세션은 서명 쿠키라 '확인 완료' 전에 복사해 둔 쿠키는 만료 시각까지 유효. 서명은 저장됐는데 응답이 유실되어 다시 누르면 10분 재설정 없이 원래 만료 시각이 적용됨
  - 후속 확인: 접수 번호로 근무자를 찾는 화면은 Task 015에서 검토. 근로자가 계약서를 받는 방법이 지금은 10분 내 화면 캡처뿐이므로 교부 의무를 법무에 확인하고 필요하면 Task 026을 출시 전으로 당길 것

**Phase 4 완료 기준**: QR 스캔부터 제출 완료까지 모바일에서 5분 내 완료되고, 주민번호/계좌는 암호화 저장되며 중복/남용이 차단된다.

---

### Phase 5: 근무시간 입력 ✅

**목표**: 연회 담당자가 행사 종료 후 실근무시간을 입력/수정한다.

- **Task 015: 근무시간 조회 및 입력 페이지** ✅ (F005, F013) [U-08 의존]
  - [x] 조회 조건: 행사 또는 근무주간, 근무자 목록(이름, 마스킹 연락처, 신청 시작/종료)
  - [x] 실근무 시작/종료, 휴게시간(분) 입력, 근무시간 합계 자동 표시, 신청 시간 기본값 채움 및 일괄 적용
  - [x] 서버 저장 시 검증(종료 > 시작, 휴게시간 범위), shift 상태 `submitted → hours_entered`
  - [x] 행사가 closed일 때만 입력 허용(U-08 가정), 마감된 주차는 읽기 전용
  - [x] Playwright MCP: 일괄 적용 후 저장, 마감 주차 읽기 전용, open 행사 입력 차단
  - [x] 완료 기준: 저장 후 목록 유지, 입력자(`hours_entered_by`) 기록
  - 확정한 가정: 신청 시간은 자동이 아니라 '신청 시간 채우기' 버튼으로 빈 건에만 채움. 휴게 기본값은 총 8시간 이상 60분, 미만 30분(총 시간 이상이면 0). 실근무 시각은 30분 단위이며 종료가 시작보다 이르면 다음 날. 급여 반영(`calculated`) 건도 마감 전이면 수정 가능하고 `hours_entered`로 돌아감. 목록은 최대 500건, 저장은 한 번에 200건(원자적)
  - 변경 요약: `supabase/migrations/20260101001500_shift_hours.sql`(dvnqzn 적용: `closed_week_ranges`, `save_shift_hours`, `guard_shifts_update`에 `EVENT_NOT_CLOSED`/`SHIFT_HOURS_INVALID`와 입력자 강제), `lib/payroll/week.ts`, `lib/work-hours/{calc,draft,queries,service}.ts`, `lib/validation/shift-hours.ts`, `app/(staff)/work-hours/{page,actions}`, `components/staff/work-hours/*`, `legalBreakMinutes` 분리, `shifts` 타입에 `Relationships` 추가
  - 테스트 체크리스트(Playwright, dvnqzn 설정의 운영 빌드)
    - [x] 신청 시간 채우기, 덮어쓰기 확인 후 일괄 적용, 저장, 새로 고침 유지, DB의 시각/상태/입력자 확인
    - [x] 자정 넘김 저장, 휴게 초과와 같은 시각 입력의 오류 표시 및 저장 차단
    - [x] open 행사와 마감 주차의 읽기 전용, 직접 REST 수정 거부(`EVENT_NOT_CLOSED`, `PAYROLL_WEEK_CLOSED`, `SHIFT_HOURS_INVALID`)
    - [x] 두 탭 충돌 안내, 충돌한 건만 최신 값으로 바뀌고 나머지 입력 유지
    - [x] 주간 조회의 여러 행사 표시, 빈 주, 잘못된 날짜/행사 주소, 조회 대상 변경 시 입력 초기화, 390px에서 페이지 가로 넘침 없음
    - [x] hr 403, 비로그인 리디렉션, hr의 Server Action 직접 호출과 REST 수정 거부, 비로그인 REST 거부
    - [x] 화면 응답과 서버 로그에 연락처 원문 없음, `pending` 건 미표시
  - 검증: tsc, lint, build, vitest 521건, 롤백 SQL, 위 체크리스트. 임시 계정과 데이터는 삭제
  - 미검증: 200건 초과 분할 저장과 500건 초과 안내(500건 상한은 단위 테스트), 저장 중 행사 재오픈 같은 동시 실행 경합
  - 후속 확인(Task 017): 주차 라벨("11월 2주차")은 `lib/payroll/week.ts`에 추가
  - 후속 확인(Task 018): `hr`에는 `shifts` UPDATE RLS 정책이 없어 `calculated` 전환에 별도 처리(전용 함수 등)가 필요. 급여 반영 건을 연회에서 수정하면 `payroll_items`는 이전 값으로 남으므로 재계산 안내 필요
  - 알려진 문제(기존): `next start` 로그의 `Date.now()` prerender 오류가 `/work-hours`에서도 출력됨

- **Task 016: 근무자 계약서 열람 연동** ✅ (F015) [U-08 의존]
  - [x] 근무시간 입력 페이지에서 근로자별 서명 계약서 열람(서명 URL, 짧은 만료)
  - [x] 계약서 열람 시 감사 로그 기록
  - [x] 계획시간과 실근무가 달라도 계약서 재작성 없음(U-08 가정) 안내 문구
  - [x] 완료 기준: 연회/ADMIN만 열람 가능, 다른 역할 차단
  - 확정한 가정: 행사 상태, 급여 마감과 관계없이 열람 가능. 열 때마다 감사 로그 1건. 서명 이미지 주소는 60초 만료. 감사 로그를 남기지 못하거나 본문 해시가 다르면 내용을 보여 주지 않음
  - 변경 요약: `lib/work-hours/contract.ts`(로그인 사용자 클라이언트로 조회, 해시 확인, `contract.view` 기록, 서명 URL 발급), `viewContract` Action, `contractViewSchema`, `components/staff/work-hours/contract-dialog.tsx`, shadcn `dialog` 추가, 근무시간 표의 '계약서' 열과 안내 문구. DB 마이그레이션과 새 service role 사용처 없음
  - 테스트 체크리스트(Playwright, dvnqzn 설정의 운영 빌드)
    - [x] 연회/ADMIN의 본문과 서명 이미지 표시, 다른 근로자 정보와 주민번호/계좌번호 미표시
    - [x] 화면 조회만으로는 기록 없음, 열람 6회에 감사 로그 6건(meta는 근무 건 id만)
    - [x] 서명 URL 유효 시간 60초, 만료된 주소와 공개 주소 거부
    - [x] open 행사, 종료 행사, 마감 주차에서 열람
    - [x] 저장 전 입력 유지, 화면 이동 후 닫힘, 390px 가로 넘침 없음과 스크롤 중 닫기 버튼 유지
    - [x] hr/finance의 화면 403, Action 직접 호출 거부, REST 조회 0건, Storage 서명 URL/다운로드 거부. 비로그인 리디렉션과 거부
    - [x] 서버 로그에 이름, 계약 본문, 서명 URL, 개인정보 없음
  - 검증: tsc, lint, build, vitest 534건, 위 체크리스트. 임시 계정, 행사, 근로자, 서명 파일, 급여 주차는 삭제(감사 로그는 남음)
  - 미검증: 휴대폰 실기기. 서명 이미지 로드 실패 안내(감사 로그 실패와 해시 불일치는 단위 테스트로만 확인)
  - 알려진 한계: 연회/ADMIN 계정은 RLS와 Storage 정책상 REST/Storage API로 계약서를 직접 조회할 수 있고 이 경로는 감사 로그가 남지 않음. 막으려면 조회 권한을 회수하고 서버 전용 조회로 바꿔야 함(`guard_shifts_update`의 `contracts` 조회도 함께 검토). 서명 URL은 만료 전까지 주소를 가진 누구나 접근 가능
  - 후속 확인: 접수 번호로 근무자를 찾는 기능(Task 014 후속)은 아직 없음

**Phase 5 완료 기준**: 행사 종료 후 근무자별 실근무시간이 저장되고, 급여 계산의 입력 데이터가 준비된다.

---

### Phase 6: 급여 계산 및 마감 ✅

**목표**: 인사 담당자가 주 단위로 급여를 자동 계산, 수정, 마감하고 관리자가 마감을 취소할 수 있다. 가정이 많은 영역이므로 계산 로직을 순수 함수로 분리하고 테스트로 고정한다.

- **Task 017: 급여 계산 엔진** ✅ (F006) [U-02, U-04, U-05, U-06 의존]
  - [x] 근무주간(월~일) 산정/라벨("11월 2주차") 함수를 `lib/payroll/week.ts`에 격리(U-02)
  - [x] 시간 집계: 일반/야간(22~06)/연장(일 8시간 초과)/휴일(법정공휴일) 구분, 휴게시간 반영
  - [x] 금액 계산: 기본급, 주휴(15시간 이상 시 기본급/5), 야간(x0.5), 연장(x1.5), 휴일(x0.5), 총급여, 고용보험(절삭), 차인지급액
  - [x] 계산 시점의 시급/요율을 `applied_wage`, `applied_ins_rate`로 스냅샷, 금액은 원 단위 정수
  - [x] 경계 케이스 단위 테스트: 정확히 15시간, 8시간 경계, 자정 넘김, 야간+연장 중복, 공휴일, 휴게시간 0
  - [x] 완료 기준: PRD 8장 산식으로 손계산한 값이 테스트와 일치(PRD에 숫자 예시 없음), 가정(U-04, U-05)이 테스트 이름/주석에 명시
  - 확정한 가정(2026-12-03): 근무일별 시급 적용(`applied_wage`는 그 주 근무일 시급의 최댓값), 휴게는 주간에서 먼저 차감하고 모자라면 야간, 휴일은 근무 시작일 기준, 주차 라벨은 월요일이 속한 달 기준. 고용보험 요율은 주 종료일 값, `day_hours`는 총 근로 - 연장, 원 단위 절삭은 항목별 주간 합산 후 1회
  - 변경 요약: `lib/payroll/week.ts`(`weekLabelParts`, `weekLabel`), `lib/payroll/hours.ts`(`aggregateDailyMinutes`), `lib/payroll/pay.ts`(`calculatePayrollItem`, `computeTotals`, `isWeeklyHolidayEligible`)와 단위 테스트. DB 마이그레이션, 화면, 새 패키지 없음
  - 검증: vitest 586건, tsc, lint, build 통과. 화면과 API가 없어 Playwright 대상 없음
  - 후속 확인(Task 018): 엔진은 DB를 읽지 않으므로 근무 건(`hours_entered`/`calculated`만), 시급, 요율, 공휴일 로딩이 필요. 예수금과 항목 수정 재계산은 `computeTotals` 사용(음수 차인지급액은 null). 같은 근로자의 겹치는 근무 시간은 엔진이 걸러내지 않고 합산하므로 경고 필요 여부 결정. 시급이 주중에 바뀐 주는 `applied_wage`만으로 금액을 재현할 수 없음
  - 후속 확인(노무): 주 40시간 초과 연장 미반영(U-04), 주휴 개근 요건 미반영(U-05)

- **Task 018: 급여 계산 페이지** ✅ (F006) [U-02 의존]
  - [x] 근무주간 조회, 근로자별 시간 집계와 급여 항목 표시, 근무시간 미입력 근로자 경고
  - [x] 자동 계산 실행(`payroll_weeks` draft 생성, `payroll_items` upsert), shift 상태 `calculated`
  - [x] 예수금 수기 입력과 항목 수정 저장(`is_manually_edited`, 수정 이력 감사 로그), 차인지급액 재계산
  - [x] Playwright MCP: 주차 선택 → 계산 → 예수금 입력 → 수정 저장, 미입력 근로자 경고 표시
  - [x] 완료 기준: 재계산 시 수기 수정 항목 덮어쓰기 여부를 사용자에게 확인
  - 확정한 가정: 예수금은 재계산해도 보존. 급여 항목 5개를 고친 건만 수기 수정으로 표시(예수금만 바꾸면 아님). 수기 수정 건이 있으면 재계산 때 일괄로 유지/덮어쓰기/취소 선택. 미입력과 근무시간 겹침은 경고만 하고 계산은 진행. 마감 주차는 읽기 전용(마감/취소는 Task 019)
  - 변경 요약: `supabase/migrations/20260101001600_payroll_calculation.sql`(dvnqzn 적용: `save_payroll_calculation`, `payroll_items` 수정 감사 트리거), `lib/payroll/{preview,queries,service}.ts`, `lib/validation/payroll-edit.ts`, `app/(staff)/payroll/{page,actions}`, `components/staff/payroll/*`, 직원 레이아웃 본문에 `min-w-0`. 새 service role 사용처와 패키지 없음
  - 테스트 체크리스트(Playwright, dvnqzn 설정의 운영 빌드)
    - [x] 계산 전 미리보기, 계산, 새로 고침 유지, 손계산 금액 일치(연장, 야간, 주휴, 고용보험 절삭)
    - [x] 미입력 근로자와 근무시간 겹침 경고
    - [x] 예수금 입력, 항목 수정, 차인지급액 음수 차단, 재계산의 취소/유지/덮어쓰기와 예수금 보존
    - [x] 연회가 급여 반영 건의 시간을 수정하면 '재계산 필요'와 '근무 정보 변경됨' 표시
    - [x] 두 탭 수정 충돌 안내와 최신 값 표시
    - [x] 마감 주차 읽기 전용, 수정 창을 연 뒤 마감된 경우의 안내, Action/REST/RPC 직접 호출 거부
    - [x] banquet/finance의 화면 403과 Action 거부, 비로그인 리디렉션, admin 계산
    - [x] 감사 로그(값이 바뀐 수정만, 개인정보 없음), 화면 응답과 서버 로그에 연락처 원문 없음, 390px 가로 넘침 없음
  - 검증: tsc, lint, build, vitest 645건, 롤백 SQL 28개 시나리오, 위 체크리스트. 임시 계정과 데이터는 삭제(감사 로그는 남음). 마감 상태는 SQL로 만들었음
  - 미검증: 동시에 계산하는 경합, 500건을 넘는 주간(나눠 읽기는 단위 테스트), 공휴일과 주중 시급 변경의 화면 확인(계산은 Task 017 테스트), 휴대폰 실기기
  - 알려진 한계: '덮어쓰기'를 고른 직후 다른 사람이 저장한 수기 수정도 덮어씀(감사 로그는 남음). hr/admin이 REST로 `payroll_items`를 직접 고치면 수기 수정 표시 없이 바꿀 수 있음(감사 로그는 남음). 급여 화면에는 행사명이 없음(hr은 `events` 조회 불가)
  - 후속 확인(Task 019): 마감은 DB에서 주차 행을 잠근 뒤 처리해야 계산과 순서가 맞음. 미입력(`submitted`) 건이나 '재계산 필요' 항목이 있는 주차의 마감을 막을지 결정(마감 주차에도 상태 배지는 계속 표시됨). 마감 취소 때 근무 건을 `hours_entered`로 되돌리면 전 항목이 '재계산 필요'가 됨
  - 알려진 문제(기존): `next start` 로그의 `Date.now()` prerender 오류가 `/payroll`에서도 출력됨

- **Task 019: 마감 확정 및 마감 취소** ✅ (F007, F014) [U-13 의존]
  - [x] 마감 확정: 상태 `closed`, `closed_by/closed_at` 기록, 이후 급여 수정/근무시간 입력 잠금(서버와 RLS 모두)
  - [x] 마감 취소: ADMIN 전용, 사유 필수, `reopened_by/reopen_reason` 기록, shift 상태 되돌림
  - [x] 이미 지급/발송된 이력이 있으면 경고 표시(U-13 가정: 이력 유지)
  - [x] 마감/마감취소를 `audit_logs`에 기록
  - [x] Playwright MCP: 마감 후 수정 시도 차단(UI와 직접 API), 인사 역할에는 취소 버튼 미노출, ADMIN 취소 후 재수정 가능
  - [x] 완료 기준: 마감된 `payroll_items`는 어떤 경로로도 UPDATE 불가
  - 확정한 가정: 미계산, '재계산 필요', 급여에 반영하지 않은 근무 건이 있으면 마감을 막음. 근무시간 미입력 건은 확인란 체크 후 마감 허용(서명 후 불참한 건은 직원이 삭제할 수 없음). 수기 수정 건의 근무 정보 변경과 근무시간 겹침은 경고만 함. 상태 변경은 DB 함수로만 하고 `payroll_weeks` 직접 UPDATE 권한은 회수
  - 변경 요약: `supabase/migrations/20260101001700_payroll_close.sql`(dvnqzn 적용: `close_payroll_week`, `reopen_payroll_week`, 상태 감사 트리거), `lib/payroll/{close,queries,service}.ts`, `lib/validation/payroll-edit.ts`, `app/(staff)/payroll/{page,actions}`, `components/staff/payroll/week-actions.tsx`, `payroll-table.tsx`(마감 후 이전 안내 숨김)
  - 테스트 체크리스트(Playwright, dvnqzn 설정의 운영 빌드)
    - [x] 계산, 마감, 마감 일시 표시, 새 계산 안내 숨김, 연회 근무시간 화면 읽기 전용
    - [x] 재계산 필요 상태의 마감 버튼 비활성과 대상자 표시, 미입력 확인란, 낡은 탭의 마감 거부
    - [x] hr에 취소 버튼 없음, hr의 취소 Action 직접 호출 거부, 비로그인 리디렉션, 연회의 급여 화면 403
    - [x] ADMIN 취소(빈 사유 버튼 비활성, 지급/발송 이력 경고) 후 근무시간 수정, 재계산, 재마감
    - [x] 직접 API: hr/admin/service의 `payroll_items` 수정/삭제/upsert, `payroll_weeks` 수정/삭제, RPC, 근무시간 저장 거부(항목 값 변화 없음)
    - [x] 감사 로그 2종, 390px 가로 넘침 없음, 서버 로그에 이름과 연락처 없음(마지막 서버 실행분 확인)
  - 검증: tsc, lint, build, vitest 682건, 롤백 SQL 38개 시나리오, 위 체크리스트. 임시 계정과 데이터는 삭제. 감사 로그는 남으며, 이력 경고 확인용으로 넣은 가짜 `excel.download` 1건(`meta.e2e019=true`)이 있음
  - 검증 중 수정: `WeekActions`와 `PayrollTable`의 key가 겹쳐 마감 버튼이 중복되고 확인 창이 '처리 중'에 멈추던 문제
  - 미검증: 마감과 근무시간 저장/급여 수정의 동시 실행 경합, 휴대폰 실기기, 이력 조회 실패 안내 화면(단위 테스트로만 확인)
  - 알려진 한계: 서버가 재계산 필요 여부를 확인한 뒤 마감하기 전에 등록된 시급/요율/공휴일은 잡지 못함. 마감자 계정은 삭제할 수 없음(`PAYROLL_WEEK_CLOSED`). 근무시간 입력자 계정도 '급여 반영' 건이 있으면 삭제할 수 없음(`SHIFT_INVALID_STATUS_TRANSITION`, 기존 문제). 앱은 계정을 비활성화만 함
  - 후속 확인(Task 021): 다운로드 로그는 `action='excel.download'`, `target_table='payroll_weeks'`, `target_id=주차 id`로 남겨야 마감 취소 경고에 잡힘
  - 후속 확인(Task 025): 경고는 `message_logs.status='success'` 건수를 사용. 발송 이력이 있는 `payroll_items`는 삭제할 수 없음(FK restrict)

**Phase 6 완료 기준**: 주차별 급여가 규칙대로 계산되고 마감/취소 흐름이 권한과 이력을 지키며 동작한다.

---

### Phase 7: 지급 정보 조회 및 엑셀 다운로드 ✅

**목표**: 재경 담당자가 마감된 주차의 이체 정보를 조회하고 엑셀을 내려받는다.

- **Task 020: 지급 정보 조회 페이지** ✅ (F008, F013)
  - [x] 마감된 주차만 선택 가능, 은행/계좌번호(마스킹)/지급액/입금계좌표시내용/예금주 목록과 인원/지급액 합계
  - [x] 권한: 재경, ADMIN(인사는 조회만 허용 여부는 U-01 가정에 따름)
  - [x] 완료 기준: 미마감 주차는 선택 목록에 없고 직접 URL 접근도 차단
  - 확정한 가정: 인사는 접근 불가(U-01: 재경=005). 계좌 마스킹을 위해 서버에서 일괄 복호화하고 조회 1회당 `pii.decrypt` 로그 1건(대상 근로자 id 목록 포함)을 남김. 은행/계좌/예금주/입금계좌표시내용은 마감 시점이 아닌 현재 값. 주차는 자동 선택하지 않음
  - 변경 요약: `lib/payments/queries.ts`, `lib/security/decrypt.ts`(`decryptWorkerAccounts`), `lib/supabase/read-all.ts`(급여 조회에서 분리), `lib/types/database.ts`(관계 추가), `app/(staff)/payments/page.tsx`, `components/staff/payments/{query-form,payment-table}.tsx`. DB 마이그레이션, 새 패키지, 새 service role 사용처 없음
  - 테스트 체크리스트(Playwright, dvnqzn 설정의 운영 빌드)
    - [x] 재경/admin: 선택 목록에 마감 주차만, 목록과 합계가 입력한 데이터와 일치, 계좌 뒤 4자리만 표시
    - [x] 미마감 주차, 월요일이 아닌 날짜, 없는 주차, 잘못된 날짜의 직접 URL은 데이터 없이 안내(감사 로그 없음)
    - [x] hr/banquet 403, 비로그인 리디렉션
    - [x] 마감 취소 후 선택 목록과 직접 URL에서 사라짐
    - [x] 조회 1회당 감사 로그 1건, `excel.download` 기록 없음, 화면 응답과 서버 로그에 계좌 원문 없음, 390px 가로 넘침 없음(표만 가로 스크롤)
    - [x] 재경의 직접 REST: 마감 주차만 조회, `account_enc` 거부, 항목 수정 0건, 감사 로그 0건
  - 검증: tsc, lint, build, vitest 695건, 위 체크리스트. 임시 계정과 데이터는 삭제(감사 로그는 남음). 마감 데이터는 service role로 직접 만들었음
  - 미검증: 500건을 넘는 주차(나눠 읽기는 단위 테스트), 계좌 확인 불가와 입금계좌표시내용 미설정 안내의 화면 표시, 휴대폰 실기기
  - 알려진 한계: 근로자가 마감 후 다시 신청해 서명하면 지난 주차의 은행/계좌/예금주도 바뀌어 보임. 새로 고침할 때마다 감사 로그가 남음
  - 알려진 문제(기존): `next start` 로그의 `Date.now()` prerender 오류가 `/payments`에서도 출력됨
  - 후속 확인(Task 021): `loadPaymentSource`와 `decryptWorkerAccounts`를 재사용. 다운로드 로그는 `action='excel.download'`, `target_table='payroll_weeks'`, `target_id=주차 id`. 계좌를 읽지 못한 근로자가 있으면 파일 생성을 막을지, 마감 시점 값 고정이 필요한지 결정

- **Task 021: 엑셀 다운로드 생성** ✅ (F008, F013, F014) [U-09, U-10 의존]
  - [x] PRD 10장 시트 "지급내역"(11개 컬럼, 계좌번호는 텍스트 형식으로 앞자리 0 보존, 마지막 행 합계)
  - [x] 서버에서 계좌번호 복호화 후 파일 생성(주민번호 미포함), 암호 없음(U-10 가정)
  - [x] 파일명 `일용직지급_YYYY-MM-N주차_YYYYMMDD.xlsx`, 다운로드 시 복호화/다운로드 감사 로그 기록
  - [x] Playwright MCP: 다운로드 파일 컬럼/합계 검증, 감사 로그 생성 확인, 재경 외 역할 차단(ADMIN은 허용)
  - [x] 완료 기준: 엑셀 합계가 화면 합계와 일치, 로그에 원문 미기록
  - 확정한 가정: 불완전한 파일은 만들지 않음(대상 0명, 입금계좌표시내용 없음, 은행 없음, 계좌 확인 불가면 거부). 은행/계좌/예금주/입금계좌표시내용은 마감 시점이 아닌 현재 값. 조회한 뒤 마감 상태가 바뀌었으면 거부. 총 근무시간은 `day_hours + overtime_hours`. 파일명의 연월은 주 월요일 기준, 날짜는 서울 기준 다운로드일. 다운로드 1회당 `pii.decrypt`(`payments.export`)와 `excel.download` 1건씩이며 기록에 실패하면 파일을 주지 않음
  - 변경 요약: `lib/payments/{excel,export}.ts`, `lib/payments/queries.ts`(파일용 컬럼, `closedAt`, 공용 정렬), `lib/validation/payment.ts`, `app/(staff)/payments/{actions.ts,page.tsx}`, `components/staff/payments/download-button.tsx`. DB 마이그레이션, 새 패키지, 새 service role 사용처 없음
  - 테스트 체크리스트(Playwright, dvnqzn 설정의 운영 빌드)
    - [x] 재경 다운로드: 파일명, 시트명, 11개 컬럼, 앞자리 0 계좌의 텍스트 서식, 행 순서와 합계가 화면과 일치
    - [x] admin 다운로드 가능, hr/banquet 403과 Action 직접 호출 거부, 비로그인 리디렉션
    - [x] 미마감 주차는 버튼이 없고 Action 직접 호출도 거부
    - [x] 마감 취소 전에 열어 둔 탭: 취소 후에는 파일 없이 미마감 안내, 재마감 후에는 거부 사유 표시 후 다시 누르면 성공
    - [x] ADMIN 마감 취소 창에 다운로드 이력 경고 표시
    - [x] 성공한 다운로드마다 감사 로그 2종 1건씩, 성공 때 조회 로그 추가 없음, 감사 meta와 서버 로그에 계좌 원문 없음, 390px 가로 넘침 없음
  - 검증: tsc, lint, build, vitest 733건, 위 체크리스트. 임시 계정과 데이터는 삭제(감사 로그는 남음). 마감 데이터와 재마감은 service role로 직접 만들었음
  - 미검증: Excel 프로그램에서 열기, 버튼 비활성 사유(입금계좌표시내용, 은행, 계좌 확인 불가)의 화면 표시(서버 거부는 단위 테스트), 500건을 넘는 주차의 실제 다운로드, 휴대폰 실기기
  - 알려진 한계: `excel.download`는 서버가 파일을 보냈다는 기록이며 저장 여부는 알 수 없음. 낡은 화면에서 거부되면 화면을 다시 읽어 조회 로그가 1건 더 남음. 근로자가 마감 후 다시 신청해 서명하면 지난 주차 파일에도 새 계좌가 들어감. 내려받은 파일에는 암호가 없음(U-10)
  - 알려진 문제(기존): `next start` 로그의 `Date.now()` prerender 오류

**Phase 7 완료 기준**: MVP 핵심 업무 흐름(행사 등록부터 지급 엑셀까지)이 끝까지 연결된다.

---

### Phase 8: 통합 테스트 및 P0 마무리

**목표**: P0 범위를 통합 검증하고 출시 가능한 상태로 만든다.

- **Task 022: 핵심 기능 통합 E2E 테스트** ✅ (F001~F013)
  - [x] Playwright MCP 전체 시나리오: 행사 등록/QR 오픈 → 모바일 제출(복수 근로자) → 행사 종료 → 근무시간 입력 → 급여 계산/예수금 → 마감 → 엑셀 다운로드 → 마감 취소 → 재수정 → 재마감
  - [x] 에러/엣지 케이스: 중복 제출, 종료된 QR, 권한 없는 접근, 마감 후 수정, 동시 수정, 주 경계 근무
  - [x] 보안 점검: 평문 개인정보 저장 여부, 로그 내 개인정보, RLS 우회 시도, service role 키 클라이언트 노출 여부
  - [x] `get_advisors` 재점검, 모바일 뷰포트/접근성 점검
  - [x] 완료 기준: 전 시나리오 통과, 치명 결함 0건
  - 진행 상황(2026-12-03): 치명 결함 0건. 실패했던 행사 수정의 두 탭 충돌 1건을 수정하고 재확인해 전 시나리오 통과(아래 미검증 항목 제외)
  - 환경: Supabase dvnqzn, 프로덕션 빌드(`next build` + `next start`), 직원 1280px/390px, 근로자 360px/390px. 임시 계정, 데이터, 서명 파일은 삭제하고 설정값을 원복해 시작 시점 행 수와 일치 확인(감사 로그는 남음)
  - 통과:
    - vitest 735건, tsc, lint, build
    - 전체 흐름: 마감 차인지급액 331,342원 → 취소/수정 → 재마감 342,144원. 화면, `payroll_items`, 엑셀이 손계산과 일치
    - 주 경계: 일 22:00~월 06:00 근무는 앞 주에 귀속(총 130,800원), 다음 주 43,600원, 공휴일 등록 후 재계산 174,400원
    - QR 상태별 안내, 재발급 전 QR, 단계 건너뛰기, 미동의/미서명, 같은 행사 재제출, 이름 불일치
    - 동시 요청: 제출/동의/서명, 계산, 마감과 근무시간 저장/급여 수정(중복 행과 마감 후 변경 없음). 두 탭 충돌 안내(근무시간, 급여 수정)
    - 마감 주차 변경 거부(화면, Server Action, REST/RPC), 공휴일/시급/요율 소급 등록 거부, 입금계좌표시내용 미설정 시 다운로드 차단
    - 보안: DB, 빌드 결과물, git 이력, 로그, 화면 응답에서 주민번호/계좌 원문과 비밀키 0건(연락처는 설계대로 `workers.phone`에만 평문). 역할별 REST/RPC/Storage 권한이 RLS 정책과 일치, `user_metadata` 위조 무효, 제출 세션 쿠키 변조와 타인 접근 거부, 세션당 11번째 제출 차단
    - 화면: 직원/로그인 14화면(390/1280px)과 근로자 화면(360px), 라이트/다크에서 페이지 가로 넘침 없음. Dialog 포커스 가두기와 Esc 복귀
  - 수정 후 통과: 행사 수정의 낡은 탭 저장이 안내 없이 덮어쓰던 문제. `updateEvent`가 화면에서 본 `updated_at`을 조건으로 저장하고 다르면 CONFLICT, 폼은 `key` 재생성 대신 `values`로 최신 값을 반영해 안내 유지(회귀 테스트 추가, 마이그레이션 없음). Playwright로 두 탭 충돌, 재저장, 같은 탭 연속 수정, 다른 탭의 QR 오픈 후 저장 확인
  - 운영 전 결정 필요:
    - Supabase 공개 가입이 켜져 있음(설정값만 확인). 역할 없는 계정은 데이터 접근 불가(SQL 모의로 확인). 대시보드에서 끌 것
    - 이름과 주민번호를 아는 사람이 서명까지 하면 계좌를 바꿀 수 있고, 마감 후 미지급 주차의 지급 계좌에도 적용됨
    - 유출 비밀번호 보호 활성화(대시보드 설정)
  - 결함 목록(비치명, 후속 확인):
    - 감사: 연회/ADMIN의 계약서 REST/Storage 직접 조회, hr/ADMIN의 `payroll_items` 직접 추가/삭제는 로그 없음. 대시보드에서 직원 계정을 삭제하면 감사 로그의 행위자가 비워짐(`on delete set null`)
    - 개인정보: 서명 전 신청은 다른 사람이 '신청 시작'을 누를 때까지 남음(Task 027의 정리 스케줄링). banquet/hr/finance는 REST로 연락처 전체 조회 가능
    - 배포: IP 횟수 제한은 `x-forwarded-for`를 덮어쓰는 프록시 뒤에서만 유효. 보안 헤더(CSP, X-Frame-Options 등) 없음
    - 접근성: 서명 패드의 키보드/스크린리더 대안 없음, 계약서 보기 Dialog 본문 키보드 스크롤 불가, `html lang="en"`, 테마 전환 버튼 이름 없음, 행 인라인 확인에서 포커스 유실, 'QR 재발급'/'비활성' 대비 3.97:1, 로그인/재설정 화면 `h1`과 비밀번호 `autocomplete` 없음, 직원 버튼 높이 44px 미만
    - 화면: 탭 제목이 스타터 문구, 비밀번호 재설정/변경과 인증 오류 화면이 영어, 390px 직원 헤더 줄바꿈
    - 근로자 안내: 이번 주가 마감이면 인적사항/동의는 접수되고 서명에서야 일반 문구로 거부됨. 같은 근로자의 동시 제출은 한쪽 기기만 이어갈 수 있음
    - 서버 로그: 직원 페이지 요청마다 `Date.now()` prerender 오류(auth-js의 초기 세션 확인이 원인, 화면과 데이터는 정상). `await connection()` 적용은 미검증
    - HTTP 상태: 권한 없음과 없는 행사 화면이 200
    - 저장소: `.playwright-mcp` 산출물이 git에 추적됨
  - advisor: 정책 없는 테이블 2와 definer 함수 5는 의도, 미사용 인덱스 2는 유지, 중복 permissive 정책 4는 의도(성능 후속), 유출 비밀번호 보호는 설정 필요
  - 제외 범위: F009 급여명세서 발송, 감사 로그 조회 화면, 계약서 PDF(미구현 P1)
  - 미검증: 휴대폰 실기기(QR 스캔, 터치 서명), Safari/Firefox, 스크린리더 청취, 200% 확대, Excel 프로그램에서 파일 열기, 500건 초과 주차, 제출 세션 만료의 실시간 대기, IP당 횟수 한도 도달과 우회, 실제 가입한 프로필 없는 계정의 REST 호출, 마감 후 급여 계산/수정 Server Action의 직접 호출

- **Task 023: 미결정 사항 확정 반영 및 P0 릴리스 준비** [U-01~U-13 의존]
  - [ ] 확정된 U-번호 항목을 코드/데이터에 반영하고 PRD 13장 갱신
  - [ ] 동의서/계약서 본문 실제 문구 반영(법무 검토 완료 전 운영 반영 금지, U-11)
  - [ ] Vercel 배포 설정, 환경변수/키 관리, HTTPS 전용, 운영 Supabase 마이그레이션
  - [ ] 완료 기준: 운영 환경 스모크 테스트 통과
  - 진행 상황(2026-12-04): DB를 Supabase rloxhm으로 이전하는 중
    - 동의서/계약서 문구는 변경될 수 있어 현재 임시 문구(v1)를 그대로 사용(U-11 미확정, 사용자 결정)
    - 빈 rloxhm에 마이그레이션 적용. 컬럼, 제약, 인덱스, 함수, 트리거, 정책, 객체 권한, 버킷, 기준 데이터가 dvnqzn과 일치. 감사 로그와 로그인 계정은 옮기지 않음
    - 새 프로젝트는 `service_role` 권한을 자동 부여하지 않아 `20260101001800_service_role_grants.sql` 추가. 스키마 기본 권한은 anon/authenticated 쪽이 dvnqzn보다 엄격한 상태로 둠
    - `.env.local`을 rloxhm으로 교체, 첫 관리자 생성, 공개 가입 비활성화 확인. 빌드와 vitest 735건 통과, 사용자가 로그인과 코드 관리 화면 확인
    - dvnqzn 초기화(사용자 승인): 앱 테이블, 함수, 정책, `private` 스키마, 로그인 계정, 마이그레이션 이력 삭제. 프로젝트는 유지. 빈 Storage 버킷 2개는 SQL 삭제가 막혀 대시보드에서 삭제 필요
    - 미검증: rloxhm에서의 전체 업무 흐름(근로자 제출, 급여 마감, 엑셀). 별도의 개발/테스트 DB가 없음
    - 남은 일: 사업주 정보 입력, 유출 비밀번호 보호와 Site URL 설정 확인, Task 023의 Vercel 배포와 스모크 테스트
  - 배포 준비(2026-12-04): 보안 응답 헤더(`next.config.ts`), `lang="ko"`와 서비스 제목, 비밀번호 재설정/변경과 인증 오류 화면 한국어화(주소의 오류 문구는 표시하지 않음), 스타터 공유 이미지 제거, `.playwright-mcp` 추적 해제, `engines` Node 26.x, 배포 절차 `docs/DEPLOY.md`. `.mcp.json`의 `supabase` 연결을 rloxhm으로 변경
    - 검증: tsc, lint, build, vitest 735건, `next start`에서 헤더와 화면 응답 확인. 브라우저에서의 서명 패드, 로그인, 재설정 메일 흐름은 미확인
  - 배포 보류(2026-12-04, 사용자 결정): localhost에서 충분히 테스트한 뒤 배포를 검토
  - localhost 자동화 E2E(2026-12-04, rloxhm, `next start`, 사용자 승인으로 임시 계정 사용)
    - 통과: 비로그인 접근 차단, 코드 등록/삭제, 행사 등록→QR→근로자 2명 제출(익일 종료 포함, 잘못된 주민번호와 중복 제출 거부)→행사 종료→근무시간→급여 계산(손계산 일치)→예수금→마감→잠금/소급 차단→지급 조회→엑셀(계좌 앞자리 0 유지)→마감 취소→재계산→재마감, 역할 4종의 메뉴와 접근 차단, 역할 변경과 비활성화 즉시 차단, 로그아웃
    - 발견(비치명): 로그인 중 역할이 바뀐 사용자에게도 "사용할 수 없는 계정입니다" 안내가 표시됨(다시 로그인하면 정상)
      - 수정(2026-12-04): 역할 변경이면 "권한이 변경되었습니다. 다시 로그인해 주세요."를 표시(비활성 계정이면 기존 문구). `/auth/signout`이 세션을 지우기 전에 서버에서 사유를 판단. tsc, lint, build, vitest 736건, 로그인 화면 문구 확인. 실제 계정의 역할 변경 흐름 재확인은 미실시
    - 미확인: 비밀번호 재설정 메일, 휴대폰 실기기, Excel 프로그램에서 열기, 주휴수당/휴일수당이 생기는 주간(단위 테스트만)
    - 정리: 테스트 행사, 근로자, 서명 파일, 임시 계정을 삭제하고 사업주 정보를 되돌림. 감사 로그 27건은 남김

---

### Phase 9: P1 기능 및 운영 고도화

**목표**: MVP 포함 P1 기능을 완성하고 운영 품질을 높인다. 일정이 빠듯하면 Phase 8 이후로 지연 가능.

- **Task 024: 감사 로그 조회 페이지** ✅ (F014, F013)
  - [x] 기간/사용자/행위별 필터 조회(일시, 사용자, 행위, 대상), 대상 행위 전체(복호화, 엑셀 다운로드, 마감, 마감 취소, 급여 수정, 권한 변경)
  - [x] 개인정보 원문 비노출, ADMIN 전용, 페이지네이션
  - [x] Playwright MCP: 각 행위 수행 후 로그 조회 확인
  - [x] 완료 기준: PRD 6장 감사 로그 페이지 요구 충족
  - 확정한 가정: 근로자 대상은 이름만 표시. 상세 열은 행위별 허용 값만 표시(`meta` 원본 비노출, 설정값 변경은 설정 이름만, 마감 취소 사유의 6자리 이상 숫자는 가림). 계약서 열람, 코드 변경, QR 재발급을 포함한 12종 모두 조회. 기본은 전체 기간 최신순 50건. 감사 로그 조회 자체는 기록하지 않음
  - 변경 요약: `lib/audit/{filters,describe,queries}.ts`, `app/(staff)/admin/audit-logs/page.tsx`, `components/staff/audit-logs/*`. 로그인한 ADMIN의 클라이언트(RLS)만 사용. 마이그레이션, 새 패키지, 환경변수 없음
  - 검증(2026-12-05): tsc, lint, build, vitest 786건. Playwright(rloxhm, `next start`, 사용자 승인)
    - [x] UI로 수행한 12종 행위(16건)의 사용자, 행위, 대상, 상세 표시
    - [x] 기간(한국 시간 자정 경계), 사용자, 행위 필터와 조합, 알 수 없는 사용자, 결과 없음, 잘못된 조건 안내, 초기화
    - [x] 120건의 3페이지 이동과 필터 유지, 범위 밖 페이지(실제 `PGRST103`)
    - [x] 연회/인사/재경 403과 메뉴 미표시, 비로그인 리디렉션, 직접 REST 조회 0건(비로그인은 401)
    - [x] 화면 응답과 서버 로그에 합성 주민번호/계좌/연락처 원문 없음, 390px 페이지 가로 넘침 없음(표만 가로 스크롤)
  - 정리: 임시 계정 4개, 행사, 근로자, 서명 파일과 이번 테스트의 감사 로그 140건(더미 124건 포함, 사용자 승인)을 삭제해 시작 시점과 일치 확인(기존 27건 유지)
  - 미검증: 휴대폰 실기기, 대량 로그의 조회 성능, 삭제된 급여 항목/계약서 대상의 화면 표시는 기존 로그와 단위 테스트로만 확인
  - 알려진 한계: 계정을 삭제하면 과거 기록의 행위자가 (알 수 없음)이 됨. REST로 직접 처리한 일부 경로는 로그가 없음(Task 022 결함 목록). 급여 계산 화면의 최근 취소 사유는 숫자를 가리지 않고 표시. 범위 밖 페이지는 "9 / 3 페이지"처럼 표시. `action` 단독 조건용 인덱스는 없음
  - 서버 로그의 `Date.now()` prerender 오류(Task 022에 기록)는 이 페이지에서도 발생

- **Task 025: 급여명세서 카카오톡 발송** (F009) [U-07 의존]
  - [ ] 마감 주차 조회, 근로자별 명세서 미리보기, 발송 상태(대기/성공/실패) 표시
  - [ ] 발송 채널 어댑터 인터페이스 정의, Mock 구현으로 상태 흐름과 재발송 완성(U-07 가정)
  - [ ] 업체 확정 시 알림톡/SMS 구현체 교체, 템플릿 심사 및 근로자 동의 문구 확인
  - [ ] `message_logs` 기록, 실패 건 재발송, 인사/ADMIN만 발송 가능(재경은 조회만)
  - [ ] Playwright MCP: Mock 성공/실패 시나리오, 재발송, 미마감 주차 차단
  - [ ] 완료 기준: 발송 상태가 목록에 반영되고 재발송이 동작

- **Task 026: 계약서 PDF 생성 및 다운로드** (F015, F004)
  - [ ] 서명된 계약서 스냅샷 기반 PDF 생성(한글 폰트 포함), 비공개 버킷 저장(`pdf_path`)
  - [ ] 제출 완료 페이지(본인 세션)와 근무시간 입력 페이지(직원)에 PDF 저장 버튼 연결, 서명 URL만 사용
  - [ ] Playwright MCP: PDF 다운로드 및 본문 해시 일치 확인, 타인 세션 접근 차단
  - [ ] 완료 기준: PDF 내용이 저장된 스냅샷과 동일

- **Task 027: 성능, 모니터링, CI 정비**
  - [ ] 목록 페이지 쿼리 인덱스 점검, 불필요한 클라이언트 번들 정리, `cacheComponents` 경계(Suspense) 점검
  - [ ] 만료 `pending` 건 정리 작업 스케줄링, 오류 로깅(개인정보 마스킹)
  - [ ] CI 파이프라인(lint, tsc, build, 단위 테스트) 구성
  - [ ] 완료 기준: CI 통과, 주요 페이지 응답 지연 기준 충족

**Phase 9 완료 기준**: P1 기능이 동작하고 운영 모니터링/CI가 갖춰진다.

---

## MVP 이후 (범위 제외, 참고)

- 소득세/지방소득세 자동 계산, 일용근로소득 지급명세서 신고 파일 (U-06)
- 은행 대량이체(펌뱅킹) 파일 연동
- 근로자 재방문 정보 자동 불러오기, 마이페이지
- 출퇴근 실시간 체크, 행사 통계 대시보드
- 다국어 안내, 개인정보 자동 파기 기능

## 기능-Task 추적표

| 기능 | 우선순위 | Task |
|---|---|---|
| F001 행사 등록/QR 발급 | P0 | 008, 009 |
| F002 인적사항 입력 | P0 | 010, 011 |
| F003 개인정보 동의 | P0 | 012 |
| F004 전자 근로계약서 | P0 | 013, 014, 026 |
| F005 근무시간 입력 | P0 | 015 |
| F006 급여 계산 | P0 | 017, 018 |
| F007 마감/마감 취소 | P0 | 019 |
| F008 지급 조회/엑셀 | P0 | 020, 021 |
| F009 명세서 카톡 발송 | P1 | 025 |
| F010 기본 인증 | P0 | 001, 003, 005 |
| F011 권한 관리 | P0 | 003, 005, 006 |
| F012 코드 관리 | P0 | 007 |
| F013 암호화/마스킹 | P0 | 004, 011, 015, 020, 021 |
| F014 감사 로그 | P1 | 004, 006, 019, 021, 024 |
| F015 계약서 열람/PDF | P1 | 014, 016, 026 |
