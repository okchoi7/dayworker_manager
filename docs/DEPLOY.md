# 배포 절차 (P0)

Vercel + Supabase 운영 배포 절차입니다. 비밀 값은 이 문서와 git, 채팅, 로그에 남기지 않습니다.

## 1. 현재 구성

| 항목 | 값 |
|---|---|
| 운영 Supabase | `rloxhmxolulihfiovpzf` (`https://rloxhmxolulihfiovpzf.supabase.co`) |
| 이전 개발 DB | `dvnqznqfkgqtbwwscwpg` (2026-12-04 초기화, 프로젝트만 유지) |
| Node.js | 26.x (`package.json`의 `engines`) |
| 배포 대상 | Vercel (미구성) |

별도의 테스트 DB가 없으므로 로컬 개발 서버의 작업도 운영 DB에 기록됩니다. 테스트가 필요하면 `dvnqzn`에 마이그레이션을 다시 적용하고 `.env.local`을 그쪽으로 바꿔 사용합니다.

## 2. 배포 전 결정

| 항목 | 내용 |
|---|---|
| Vercel 요금제 | Hobby는 비상업적 개인 용도로 제한됩니다([fair use](https://vercel.com/docs/limits/fair-use-guidelines)). 사내 업무 시스템은 Pro가 필요할 수 있습니다 |
| 도메인 | `*.vercel.app` 또는 자체 도메인. QR을 인쇄한 뒤 도메인을 바꾸면 인쇄물을 다시 만들어야 합니다 |
| 함수 리전 | 기본값은 미국 동부(`iad1`)입니다. Supabase 프로젝트의 리전(대시보드 Project Settings)과 가까운 곳으로 설정합니다. 서울은 `icn1`입니다([리전 설정](https://vercel.com/docs/functions/configuring-functions/region)) |
| 동의서/계약서 문구 | 현재 `[임시 문구] 법무 검토 전 운영 반영 금지(U-11)`가 근로자 화면에 그대로 보입니다. 실제 근로자에게 받기 전에 확정해야 합니다 |

## 3. 환경변수

Vercel 프로젝트의 **Production** 환경에만 넣습니다.

| 이름 | 비밀 | 값 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 아니오 | 운영 Supabase URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 아니오 | publishable 키 |
| `SUPABASE_SERVICE_ROLE_KEY` | 예 | secret(또는 service_role) 키 |
| `PII_ENCRYPTION_KEY` | 예 | 주민번호/계좌 암호화 키(32바이트 base64) |
| `RRN_HMAC_KEY` | 예 | 주민번호 해시 키(32바이트 base64) |
| `SUBMIT_SESSION_SECRET` | 예 | 근로자 제출 세션 서명 키(32바이트 base64) |
| `APP_BASE_URL` | 아니오 | 운영 주소(`https://...`). QR에 담깁니다 |

- `NEXT_PUBLIC_*` 값은 빌드할 때 코드에 포함됩니다. 바꾸면 다시 배포해야 합니다.
- **Preview 환경에는 운영 키를 넣지 않습니다.** Preview 주소는 별도의 검증 없이 배포되는 코드가 실행됩니다.
- 비밀 값은 Vercel에서 Sensitive로 저장합니다.

### 키 관리

- 세 키는 서로 다른 값이어야 합니다. 같으면 앱이 오류를 냅니다(`lib/security/keys.ts`).
- 새 키 생성: `openssl rand -base64 32`
- **로컬과 운영이 같은 DB를 쓰면 `PII_ENCRYPTION_KEY`와 `RRN_HMAC_KEY`도 같아야 합니다.** 다르면 한쪽에서 저장한 주민번호/계좌번호를 다른 쪽에서 읽지 못하고, 같은 근로자가 중복 생성됩니다.
- 운영 데이터가 쌓이기 전에 두 키를 확정하고, 비밀번호 관리자 등 저장소 밖에 백업합니다. `PII_ENCRYPTION_KEY`를 잃으면 암호문을 복구할 수 없습니다.
- 키 교체 기능은 없습니다. 데이터가 있는 상태에서 값을 바꾸지 않습니다.
- `SUBMIT_SESSION_SECRET`은 바꿔도 됩니다. 진행 중인 근로자 제출만 처음부터 다시 해야 합니다.

## 4. 데이터베이스

운영 DB에는 `supabase/migrations/`의 19개 마이그레이션이 적용되어 있습니다.

- 원격 이력의 version은 적용 시각이라 파일명의 번호와 다릅니다. `supabase db push`를 그대로 실행하면 전체를 다시 적용하려 하므로, CLI를 쓰기 전에 `supabase migration repair`로 이력을 맞춥니다. 지금까지는 Supabase MCP의 `apply_migration`으로 적용했습니다.
- 새 마이그레이션에서 테이블이나 함수를 만들면 `anon`, `authenticated` 권한을 명시합니다. `service_role` 기본 권한은 `20260101001800_service_role_grants.sql`이 설정합니다.
- 적용 후 Supabase advisor를 확인합니다. 의도한 항목은 정책 없는 테이블 2개(`shift_worker_drafts`, `submit_rate_limits`)와 로그인 사용자가 실행하는 definer 함수 5개입니다.
- 마이그레이션 전에 백업 상태를 확인합니다. 자동 백업과 시점 복구는 요금제에 따라 다릅니다.

## 5. Supabase Auth 설정 (대시보드)

- [x] 공개 가입 비활성화 (2026-12-04 확인)
- [ ] Site URL: 운영 주소
- [ ] Redirect URLs: `<운영 주소>/auth/update-password` (로컬에서도 재설정하면 `http://localhost:3000/auth/update-password` 추가)
- [ ] 유출 비밀번호 보호 (요금제에 따라 없을 수 있음)
- [ ] 비밀번호 재설정 메일 수신 확인. 기본 메일 발송은 횟수 제한이 있으므로 필요하면 SMTP를 설정합니다

### 첫 관리자 계정

운영 DB에는 2026-12-04에 만들었습니다. 새 DB에서는 다음 순서로 만듭니다.

1. 대시보드 Authentication > Users > Add user (Auto Confirm User)
2. SQL Editor에서 이메일을 지정해 실행합니다.

```sql
with target as (
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
  where email = '<관리자 이메일>'
  returning id
)
insert into public.profiles (user_id, name, role)
select id, '관리자', 'admin' from target;
```

이후 직원 계정은 앱의 사용자 권한 관리 화면에서 만듭니다.

## 6. Vercel 배포

1. GitHub 저장소를 Vercel 프로젝트로 가져옵니다(Framework: Next.js, 빌드 설정은 기본값).
2. 3장의 환경변수를 Production에 입력합니다.
3. Settings에서 Node.js 버전(26.x)과 함수 리전을 확인합니다.
4. 배포 후 `APP_BASE_URL`과 Supabase의 Site URL, Redirect URLs를 실제 주소로 맞추고, 바꿨으면 다시 배포합니다.

확인할 것:

- `http://` 접속이 `https://`로 전환됨
- 응답 헤더에 `X-Frame-Options`, `Content-Security-Policy`, `Strict-Transport-Security`가 있음(`next.config.ts`)
- 행사 QR 화면의 주소가 운영 도메인
- 근로자 제출 횟수 제한은 `x-forwarded-for`를 덮어쓰는 프록시를 전제합니다. Vercel 앞에 다른 프록시를 두면 다시 검토합니다(`lib/submission/rate-limit.ts`)

## 7. 운영 개시 전 확인

- [ ] 코드 관리: 사업주 정보(`(설정 필요)` 제거), 입금계좌표시내용, 시급, 고용보험 요율, 법정공휴일
- [ ] 동의서/계약서 확정 문구(새 version 추가, 기존 version은 수정하지 않음)
- [ ] 휴대폰 실기기에서 QR 스캔과 터치 서명
- [ ] 엑셀 파일을 Excel에서 열기
- [ ] 전체 흐름 스모크 테스트(행사 등록 → 제출 → 근무시간 → 계산 → 마감 → 엑셀). 테스트 데이터를 지워도 감사 로그는 남습니다

## 8. 롤백

- 앱: Vercel의 이전 배포로 되돌립니다(Instant Rollback). 환경변수 변경은 되돌려지지 않습니다.
- DB: 마이그레이션의 자동 되돌리기는 없습니다. 되돌리는 마이그레이션을 새로 작성하거나 백업에서 복구합니다.

## 알려진 사항

- `npm audit --omit=dev`: `exceljs`가 쓰는 `uuid`의 moderate 2건(2026-12-04). 자동 수정은 `exceljs`를 3.4.0으로 낮추는 호환성 변경이라 적용하지 않았습니다. advisory는 `buf` 인자를 넘기는 v3/v5/v6 호출에 대한 것입니다.
- 그 밖의 비치명 결함은 `docs/ROADMAP.md`의 Task 022 결함 목록을 참고합니다.
