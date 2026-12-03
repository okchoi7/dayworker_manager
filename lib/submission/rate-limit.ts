import "server-only";

import { createHmac } from "node:crypto";

import { getSubmitSessionKey } from "@/lib/security/keys";
import { createServiceClient } from "@/lib/supabase/service";

import {
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_SECONDS,
  STEP_RATE_LIMIT_SESSION_MAX,
} from "./constants";

/**
 * 접속 IP. x-forwarded-for 는 이를 덮어쓰는 프록시(Vercel 등) 뒤에서만 믿을 수 있다.
 * IP 원문은 로그에 남기지 않으며, 횟수 제한에는 해시만 저장한다(동의 이력에는 원문을 남긴다).
 */
export function getClientIp(headers: Pick<Headers, "get">): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** 이번 시도를 세고 한도 안이면 true. 확인에 실패하면 throw (통과시키지 않는다). */
async function hit(subject: string, limit: number): Promise<boolean> {
  const key = createHmac("sha256", getSubmitSessionKey()).update(subject).digest("hex");

  const { data, error } = await createServiceClient().rpc("hit_submit_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
  });
  if (error) throw new Error("제출 횟수를 확인하지 못했습니다.");
  return data === true;
}

/** 새 세션 발급: 행사+IP 단위 */
export function checkSubmitRate(ip: string, eventId: string): Promise<boolean> {
  return hit(`ip:${eventId}:${ip}`, RATE_LIMIT_MAX);
}

/** 단계 제출: 세션 단위와 행사+IP 단위. 세션 한도를 넘은 시도는 공용 IP 의 횟수를 쓰지 않는다. */
async function hitStep(
  step: "info" | "consent" | "contract",
  ip: string,
  eventId: string,
  sid: string,
): Promise<boolean> {
  if (!(await hit(`${step}-sid:${sid}`, STEP_RATE_LIMIT_SESSION_MAX))) return false;
  return hit(`${step}-ip:${eventId}:${ip}`, RATE_LIMIT_MAX);
}

/** 인적사항 제출. 중복/이름 불일치 응답으로 주민번호를 대입해 보는 것을 늦춘다. */
export function checkInfoSubmitRate(ip: string, eventId: string, sid: string): Promise<boolean> {
  return hitStep("info", ip, eventId, sid);
}

/** 동의 제출. 서명 파일 업로드를 반복하는 것을 막는다. */
export function checkConsentSubmitRate(ip: string, eventId: string, sid: string): Promise<boolean> {
  return hitStep("consent", ip, eventId, sid);
}

/** 계약 서명 제출. 서명 파일 업로드를 반복하는 것을 막는다. */
export function checkContractSubmitRate(ip: string, eventId: string, sid: string): Promise<boolean> {
  return hitStep("contract", ip, eventId, sid);
}
