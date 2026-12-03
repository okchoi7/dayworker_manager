import "server-only";

import { createServiceClient } from "@/lib/supabase/service";

// 비로그인 근로자용 QR 토큰 검증. 행사 종료와 재발급이 바로 반영되도록 캐시하지 않는다.

/** events_qr_token_format 제약과 같은 형식. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type QrEntry =
  | {
      state: "ready";
      event: { name: string; eventDate: string; workPlace: string; workTask: string };
    }
  | { state: "not_open" | "closed" | "invalid" };

/** 조회 실패는 throw (잘못된 QR과 구분한다). 근무일 확인은 Task 010. */
export async function resolveQrToken(token: string): Promise<QrEntry> {
  if (!TOKEN_PATTERN.test(token)) return { state: "invalid" };

  const { data, error } = await createServiceClient()
    .from("events")
    .select("name, event_date, work_place, work_task, status")
    .eq("qr_token", token)
    .maybeSingle();
  if (error) throw new Error("행사를 확인하지 못했습니다.");

  if (!data) return { state: "invalid" };
  if (data.status === "draft") return { state: "not_open" };
  if (data.status !== "open") return { state: "closed" };
  return {
    state: "ready",
    event: {
      name: data.name,
      eventDate: data.event_date,
      workPlace: data.work_place,
      workTask: data.work_task,
    },
  };
}
