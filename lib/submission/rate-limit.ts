import "server-only";

import { createHmac } from "node:crypto";

import { getSubmitSessionKey } from "@/lib/security/keys";
import { createServiceClient } from "@/lib/supabase/service";

import { RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_SECONDS } from "./constants";

/**
 * 접속 IP. x-forwarded-for 는 이를 덮어쓰는 프록시(Vercel 등) 뒤에서만 믿을 수 있다.
 * IP 원문은 저장하거나 로그에 남기지 않는다.
 */
export function getClientIp(headers: Pick<Headers, "get">): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** 이번 시도를 세고, 행사+IP 의 한도 안이면 true. 확인에 실패하면 throw (통과시키지 않는다). */
export async function checkSubmitRate(ip: string, eventId: string): Promise<boolean> {
  const key = createHmac("sha256", getSubmitSessionKey())
    .update(`ip:${eventId}:${ip}`)
    .digest("hex");

  const { data, error } = await createServiceClient().rpc("hit_submit_rate_limit", {
    p_key: key,
    p_limit: RATE_LIMIT_MAX,
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
  });
  if (error) throw new Error("제출 횟수를 확인하지 못했습니다.");
  return data === true;
}
