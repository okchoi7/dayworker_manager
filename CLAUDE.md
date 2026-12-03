# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Next.js + Supabase 스타터 킷(`with-supabase` 예제) 기반 프로젝트입니다. App Router, React 19, TypeScript, Tailwind CSS 4, shadcn/ui를 사용합니다. 커밋 메시지는 한국어로 작성합니다.

## 명령어

```bash
npm run dev       # 개발 서버 (localhost:3000)
npm run build     # 프로덕션 빌드
npm run start     # 빌드 결과 실행
npm run lint      # ESLint 전체 검사
npx eslint <파일>  # 단일 파일 검사
npx tsc --noEmit  # 타입 체크
npm test          # Vitest 단위 테스트
```

- 단위 테스트는 Vitest(`npm test`, `npm run test:watch`)이며 `*.test.ts`를 소스 옆에 둡니다. `server-only`는 테스트에서 빈 모듈로 대체됩니다(`vitest.config.mts`).
- `typecheck`, `format:check`, `check-all` 스크립트는 `docs/guides/nextjs-16.md`에 나오지만 `package.json`에는 없습니다.

## 환경 변수

`.env.local`에 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`가 필요합니다. 키 변수 이름은 `ANON_KEY`가 아니라 `PUBLISHABLE_KEY`입니다(값은 기존 anon 키도 가능).

QR 접속 주소는 `APP_BASE_URL`로 정합니다(`lib/events/qr.ts`). 비우면 Vercel 운영 도메인을, 개발 환경에서는 `http://localhost:3000`을 쓰며, 둘 다 없는 운영 환경에서는 오류입니다.

근로자 제출 세션 서명과 IP 해시에는 서버 전용 `SUBMIT_SESSION_SECRET`(32바이트 base64, 개인정보 키와 다른 값)을 씁니다. 기준값(세션 시간, 횟수 제한)은 `lib/submission/constants.ts`에 있습니다.

`lib/utils.ts`의 `hasEnvVars`가 false이면 proxy의 인증 검사를 건너뛰고 UI는 설정 안내를 보여줍니다.

## 아키텍처

`src` 폴더 없이 루트에 `app/`, `components/`, `lib/`를 두며 import alias는 `@/*`입니다.

### Supabase 클라이언트와 인증 흐름

실행 위치에 따라 클라이언트가 세 가지입니다.

| 파일 | 사용 위치 |
|---|---|
| `lib/supabase/server.ts` | Server Component, Route Handler, Server Action (`await createClient()`) |
| `lib/supabase/client.ts` | Client Component |
| `lib/supabase/proxy.ts` | 루트 `proxy.ts`가 호출하는 `updateSession` (Next.js 16에서 middleware를 대체) |

- 서버 클라이언트는 전역 변수에 보관하지 않고 요청마다 새로 만듭니다(Fluid compute).
- `server.ts`의 `setAll`은 Server Component에서 실패해도 무시합니다. 세션 갱신은 proxy가 담당합니다.
- proxy에서 `createServerClient`와 `auth.getClaims()` 사이에 다른 코드를 넣지 않으며, `supabaseResponse`를 그대로 반환합니다. 새 응답을 만들면 쿠키를 복사해야 합니다. 어기면 사용자가 임의로 로그아웃됩니다.
- **라우트는 기본적으로 보호됩니다.** 비로그인 사용자는 `/`, `/auth/*`, `/login*`을 제외한 모든 경로에서 `/auth/login`으로 리다이렉트됩니다. 공개 페이지를 추가하려면 `lib/supabase/proxy.ts`의 조건을 수정해야 합니다.
- 서버에서 사용자 확인은 `getUser()`보다 빠른 `auth.getClaims()`를 사용합니다.
- 로그인, 가입, 비밀번호 재설정, 로그아웃은 Server Action이 아니라 `components/*-form.tsx` 등의 Client Component에서 브라우저 클라이언트로 처리합니다. 이메일 OTP 검증은 `app/auth/confirm/route.ts`가 담당합니다.

### 렌더링과 캐싱

`next.config.ts`에 `cacheComponents: true`, `partialPrefetching: true`가 설정되어 있습니다.

- 쿠키, 세션 등 요청 시점 데이터를 읽는 컴포넌트는 `<Suspense>` 안에 두어야 합니다. 그렇지 않으면 빌드가 실패합니다. `app/page.tsx`의 `RoleRedirect`와 `app/(staff)/layout.tsx`의 `StaffShell`이 이 패턴입니다.
- 캐싱 관련 코드를 쓰기 전에 설치된 버전의 문서(`node_modules/next/dist/docs/`)를 확인합니다. `package.json`의 `next`가 `latest`라서 버전이 바뀔 수 있습니다.

### UI

- shadcn/ui 스타일은 `base-vega`이며 Radix가 아닌 **Base UI**(`@base-ui/react`) 기반입니다. `asChild`는 없고 `render` prop을 사용합니다(`components/theme-switcher.tsx` 참고).
- 링크를 버튼 모양으로 만들 때는 `<Link className={buttonVariants(...)}>`를 사용합니다(`components/auth-button.tsx`).
- `cn`은 `cn` 패키지에서 옵니다. `components/ui/*`는 직접 import하고, 그 외 코드는 `@/lib/utils`의 re-export를 사용합니다.
- Tailwind 4라서 설정 파일이 없습니다. 테마 토큰은 `app/globals.css`의 CSS 변수와 `@theme inline`에 정의하며, 다크 모드는 `next-themes`의 `.dark` 클래스 방식입니다.

## 개발 지침과 도구

- `docs/guides/nextjs-16.md`: Next.js 개발 규칙(App Router 전용, Server Component 우선, `params`·`searchParams`·`cookies()`·`headers()`는 `await`). 일부 예제(`middleware.ts`, `experimental.turbo`, `next/server`의 `unauthorized`)는 현재 프로젝트 구성이나 API와 맞지 않을 수 있으므로 코드와 공식 문서를 우선합니다.
- `.claude/agents/`: Next.js, Supabase, 마크업, 코드 리뷰, PRD, 로드맵 전담 서브에이전트가 정의되어 있습니다.
- `.mcp.json`: supabase, playwright, context7, shadcn, shrimp-task-manager MCP 서버를 사용합니다. shrimp-task-manager의 데이터는 `shrimp_data/`에 저장됩니다.
