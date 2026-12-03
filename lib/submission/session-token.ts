import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { getSubmitSessionKey } from "@/lib/security/keys";

// 형식: base64url(JSON).base64url(HMAC-SHA256). 내용은 암호화하지 않으므로 개인정보를 넣지 않는다.
// 단계는 담지 않는다. 단계는 DB 상태에서 판정한다(steps.ts).

export type SubmitSession = {
  v: 1;
  /** 행사 id */
  eid: string;
  /** 세션 식별자 */
  sid: string;
  /** 인적사항 제출 후 생기는 근무 건 */
  shiftId?: string;
  /** 만료 시각 (epoch 초) */
  exp: number;
};

const MAX_LENGTH = 1024;

function sign(body: string): string {
  return createHmac("sha256", getSubmitSessionKey()).update(`session:${body}`).digest("base64url");
}

export function signSubmitSession(session: SubmitSession): string {
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** 서명, 형식, 만료 중 하나라도 어긋나면 null. 키 설정 오류는 throw. */
export function verifySubmitSession(
  raw: string | undefined,
  now: Date = new Date(),
): SubmitSession | null {
  if (!raw || raw.length > MAX_LENGTH) return null;
  const [body, signature, ...rest] = raw.split(".");
  if (!body || !signature || rest.length > 0) return null;

  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!isSubmitSession(value)) return null;
  return value.exp * 1000 > now.getTime() ? value : null;
}

function isSubmitSession(value: unknown): value is SubmitSession {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  return (
    s.v === 1 &&
    typeof s.eid === "string" &&
    s.eid !== "" &&
    typeof s.sid === "string" &&
    s.sid !== "" &&
    (s.shiftId === undefined || (typeof s.shiftId === "string" && s.shiftId !== "")) &&
    typeof s.exp === "number" &&
    Number.isFinite(s.exp)
  );
}
