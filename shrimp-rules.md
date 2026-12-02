# Development Guidelines (AI Agent 전용)

## 프로젝트 개요

- 목적: 연회장 일용직 관리 시스템 MVP (QR 근로자 제출 → 근무시간 → 급여 계산 → 재경 엑셀)
- 스택: Next.js 16 App Router + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui(base-vega, **Base UI**) + Supabase(Auth, PostgreSQL+RLS, Storage)
- 기반: `with-supabase` 스타터. 스타터 잔재(`components/tutorial/*`, `hero.tsx`, `deploy-button.tsx`, `next-logo.tsx`, `supabase-logo.tsx`, `env-var-warning.tsx`)는 기능 구현 시 제거 대상이며 새 코드에서 참조 금지
- 커밋 메시지와 문서는 **한국어**로 작성

## 기준 문서 (작업 전 반드시 확인)

| 문서 | 용도 |
|---|---|
| `docs/PRD.md` | 요구사항, 역할/권한, 테이블(9장), 상태 흐름(7장), 미결정 사항(U-번호, 13장) |
| `docs/ROADMAP.md` | Task 번호와 순서, 완료 기준, 임시 가정 |
| `docs/guides/nextjs-16.md` | Next.js 규칙. `middleware.ts`, `experimental.turbo`, `next/server`의 `unauthorized` 예제는 따르지 않음 |
| `CLAUDE.md` | 명령어, 아키텍처 요약 |

- Task 구현 전 `docs/ROADMAP.md`의 해당 Task 항목과 `docs/PRD.md` 관련 장을 읽는다
- Task 완료 시 `docs/ROADMAP.md`의 체크박스를 `- [x]`로, Task/Phase 제목에 `✅`를 표시한다
- ROADMAP의 각 Task 완료 후 **중단하고 지시를 기다린다** (다음 Task 자동 진행 금지)

## 디렉터리 규칙

- `src/` 사용 금지. 루트에 `app/`, `components/`, `lib/` 배치, import는 `@/*`
- 직원용 라우트: `app/(staff)/...` / 근로자 QR 라우트: `app/w/[token]/...` (ROADMAP Task 001 기준)
- 도메인 로직: `lib/` 하위 (`lib/auth/permissions.ts`, `lib/payroll/week.ts` 등 ROADMAP에 명시된 경로 사용)
- `components/ui/*`: shadcn 생성물. 직접 수정 최소화
- 신규 shadcn 컴포넌트는 shadcn MCP(`get_add_command_for_items`) 또는 `npx shadcn add`로 추가

## Supabase 및 인증 규칙

| 실행 위치 | 사용 파일 |
|---|---|
| Server Component / Route Handler / Server Action | `lib/supabase/server.ts` → `await createClient()` |
| Client Component | `lib/supabase/client.ts` |
| 루트 `proxy.ts` | `lib/supabase/proxy.ts`의 `updateSession` |

- 서버 클라이언트를 **전역 변수에 저장 금지**. 요청마다 새로 생성
- `lib/supabase/proxy.ts`에서 `createServerClient`와 `auth.getClaims()` 사이에 코드 삽입 금지
- proxy에서 새 `NextResponse`를 만들면 `supabaseResponse`의 쿠키를 복사한다
- 서버 사용자 확인은 `auth.getClaims()` 사용 (`getUser()` 지양)
- 비로그인 기본 보호 경로. 공개 경로 추가는 `lib/supabase/proxy.ts` 조건 수정이 **유일한 방법**. 현재 공개: `/`, `/auth/*`, `/login*`. 근로자 QR 라우트 추가 시 `/w` 공개 조건을 **반드시 같이** 추가
- 직원 로그인/로그아웃 등 기존 인증은 Client Component(`components/*-form.tsx`)에서 브라우저 클라이언트로 처리. Server Action으로 바꾸지 않는다
- 이메일 OTP 검증은 `app/auth/confirm/route.ts`
- 역할 판별은 JWT `app_metadata.role`, 권한 매핑 상수는 `lib/auth/permissions.ts` **한 곳**에만 둔다 (U-01)
- `SUPABASE_SERVICE_ROLE_KEY`, `PII_ENCRYPTION_KEY`, `RRN_HMAC_KEY`는 서버 전용. `NEXT_PUBLIC_` 접두사 금지, Client Component import 금지
- 환경 변수 이름은 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`ANON_KEY` 아님)
- 근로자 제출은 service role을 쓰는 Server Action에서만 처리하고 직원 인증 흐름과 분리
- 스키마 변경은 Supabase MCP `apply_migration`으로 수행하고, 변경 후 `get_advisors`로 보안 점검. 모든 테이블 RLS 활성화

## 렌더링/캐싱 규칙

- `next.config.ts`에 `cacheComponents: true`, `partialPrefetching: true`. 설정 변경 금지
- 쿠키/세션/headers 등 요청 시점 데이터를 읽는 컴포넌트는 반드시 `<Suspense>`로 감싼다 (예: `components/auth-button.tsx`, `app/protected/page.tsx`의 `UserDetails`). 안 하면 빌드 실패
- `params`, `searchParams`, `cookies()`, `headers()`는 `await`
- 기본은 Server Component. `"use client"`는 상호작용(폼, 서명 패드, 테마)이 필요한 말단 컴포넌트에만
- 캐싱 코드 작성 전 `node_modules/next/dist/docs/` 확인 (`next`가 `latest`)

## UI 규칙

- shadcn은 **Base UI** 기반: `asChild` 사용 금지, `render` prop 사용 (참고 `components/theme-switcher.tsx`)
  - 금지: `<Button asChild><Link/></Button>`
  - 허용: `<Link className={buttonVariants({ variant: "outline" })}>` (참고 `components/auth-button.tsx`)
- `cn`: `components/ui/*`는 `cn` 패키지에서 직접 import, 그 외는 `@/lib/utils`의 re-export 사용
- Tailwind 4: `tailwind.config.*` 생성 금지. 토큰은 `app/globals.css`의 CSS 변수와 `@theme inline`에 정의
- 다크 모드: `next-themes`의 `.dark` 클래스. 하드코딩 색상 대신 테마 토큰 사용
- 근로자 화면은 **모바일 우선**, 직원 화면은 데스크톱 우선 + 반응형
- UI 텍스트는 한국어

## 보안/개인정보 규칙 (PRD 기준)

- 주민번호/계좌번호: AES-256-GCM 암호화 저장, 중복 판별은 HMAC 해시(키 분리). 평문 저장 금지
- 복호화는 지정된 진입점 함수로만 수행하고 호출 시 `audit_logs`에 기록(원문 미기록)
- 로그, 에러 메시지, 클라이언트 응답에 개인정보 원문 출력 금지. 화면은 마스킹 유틸 사용
- 서명 이미지, 계약서 PDF는 비공개 Storage 버킷. public URL 사용 금지
- 동의서/계약서 템플릿은 placeholder(U-11). 법무 검토 전 운영 반영 금지

## 비즈니스 로직 규칙

- U-번호 임시 가정은 ROADMAP의 "미결정 사항 대응 요약" 표를 따른다. 가정을 코드에 흩뿌리지 말고 표에 명시된 격리 위치(순수 함수/상수 한 곳)에 둔다
- 급여 계산(연장/야간/주휴/고용보험)은 **순수 함수**로 분리하고 가정을 단위 테스트로 고정
- 상태 전환(events: draft→open→closed, closed→open 재오픈)은 서버에서 검증. 클라이언트 검증에만 의존 금지
- 마감된 주차의 `payroll_items`는 수정 불가. 마감 취소는 admin만, 사유 필수
- QR 토큰 검증은 요청마다 행사 상태를 조회한다 (캐시 금지)

## 파일 동시 수정 규칙

| 변경 | 같이 수정 |
|---|---|
| 새 공개 라우트 추가 | `lib/supabase/proxy.ts` 공개 조건 |
| 새 테이블/컬럼 | 마이그레이션, RLS 정책, 타입 정의, Zod 스키마, `docs/PRD.md` 9장 |
| 역할/권한 변경 | `lib/auth/permissions.ts`, RLS 정책, 내비게이션 메뉴, `docs/PRD.md` 3장 |
| 환경 변수 추가 | `.env.example`, `lib/utils.ts`(필요 시 `hasEnvVars`), `CLAUDE.md` 환경 변수 절 |
| 의존성/명령어/구조 변경 | `CLAUDE.md` 해당 절 |
| Task 완료 | `docs/ROADMAP.md` 체크박스와 ✅ |

## 검증 워크플로우

1. 구현 → `npx tsc --noEmit` → `npm run lint` (또는 `npx eslint <파일>`) → `npm run build`
2. UI/플로우 검증은 Playwright MCP로 수행 (테스트 프레임워크는 아직 없음. 순수 함수 러너는 Task 004에서 결정)
3. 라이브러리 API는 context7 MCP로 최신 문서 확인 후 사용 (React Hook Form, Zod, signature_pad, qrcode, exceljs 등)
4. `typecheck`, `format:check`, `check-all` 스크립트는 **존재하지 않는다**. 호출 금지

## AI 결정 기준

- 요구가 PRD/ROADMAP과 충돌 → PRD/ROADMAP 우선, 충돌 내용을 사용자에게 보고
- 미결정 사항(U-xx) 만나면 → ROADMAP 표의 임시 가정으로 진행하고 가정을 코드 주석 대신 해당 격리 지점에 기록
- 공개/비공개 경로 판단 불가 → **비공개(보호)** 로 처리
- 서버/클라이언트 판단 불가 → Server Component로 시작
- 문서 예제와 설치된 Next.js 동작이 다르면 → 설치된 버전 문서와 실제 코드를 따른다

## 금지 사항

- `middleware.ts` 생성 (Next.js 16은 `proxy.ts`)
- `src/` 폴더 도입, `tailwind.config.js` 생성
- `asChild` 사용, Radix 전용 API 신규 사용
- Supabase 클라이언트 전역 캐싱, proxy 쿠키 처리 로직 우회
- service role 키/암호화 키의 클라이언트 노출
- 개인정보 평문 저장·로깅
- `.env*`, `shrimp_data/` 커밋 (`.env`는 gitignore 대상)
- 요청 범위를 넘는 스타터 코드 대규모 삭제/리팩터링
