import "server-only";

import { createHmac } from "node:crypto";

import { getSubmitSessionKey } from "@/lib/security/keys";
import { createServiceClient } from "@/lib/supabase/service";

import {
  INFO_RATE_LIMIT_SESSION_MAX,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_SECONDS,
} from "./constants";

/**
 * 접속 IP. x-forwarded-for 는 이를 덮어쓰는 프록시(Vercel 등) 뒤에서만 믿을 수 있다.
 * IP 원문은 저장하거나 로그에 남기지 않는다.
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

/**
 * 인적사항 제출: 세션 단위와 행사+IP 단위. 중복/이름 불일치 응답으로 주민번호를 대입해 보는 것을 늦춘다.
 * 세션 한도를 넘은 시도는 공용 IP 의 횟수를 쓰지 않는다.
 */
export async function checkInfoSubmitRate(
  ip: string,
  eventId: string,
  sid: string,
): Promise<boolean> {
  if (!(await hit(`info-sid:${sid}`, INFO_RATE_LIMIT_SESSION_MAX))) return false;
  return hit(`info-ip:${eventId}:${ip}`, RATE_LIMIT_MAX);
}
