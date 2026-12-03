import "server-only";

import { todayInSeoul } from "@/lib/codes/rates";
import type { EventStatus } from "@/lib/domain/status";
import { createServiceClient } from "@/lib/supabase/service";

// 비로그인 근로자용 QR 토큰 검증. 행사 종료와 재발급이 바로 반영되도록 캐시하지 않는다.

/** events_qr_token_format 제약과 같은 형식. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type TokenEvent = {
  id: string;
  name: string;
  eventDate: string;
  workPlace: string;
  workTask: string;
  status: EventStatus;
};

export type QrEntry =
  | {
      state: "ready";
      event: Pick<TokenEvent, "name" | "eventDate" | "workPlace" | "workTask">;
    }
  | { state: "not_open" | "closed" | "date_mismatch" | "invalid" };

/** 토큰에 해당하는 행사. 상태와 근무일은 호출자가 판단한다. 조회 실패는 throw. */
export async function findEventByToken(token: string): Promise<TokenEvent | null> {
  if (!TOKEN_PATTERN.test(token)) return null;

  const { data, error } = await createServiceClient()
    .from("events")
    .select("id, name, event_date, work_place, work_task, status")
    .eq("qr_token", token)
    .maybeSingle();
  if (error) throw new Error("행사를 확인하지 못했습니다.");
  if (!data) return null;

  return {
    id: data.id,
    name: data.name,
    eventDate: data.event_date,
    workPlace: data.work_place,
    workTask: data.work_task,
    status: data.status,
  };
}

/** 새 신청을 받을 수 있는지. 근무일은 한국 시간 오늘이 행사일이어야 한다. */
export function judgeEntry(event: TokenEvent | null): QrEntry {
  if (!event) return { state: "invalid" };
  if (event.status === "draft") return { state: "not_open" };
  if (event.status !== "open") return { state: "closed" };
  if (event.eventDate !== todayInSeoul()) return { state: "date_mismatch" };

  const { name, eventDate, workPlace, workTask } = event;
  return { state: "ready", event: { name, eventDate, workPlace, workTask } };
}

/** 조회 실패는 throw (잘못된 QR과 구분한다). */
export async function resolveQrToken(token: string): Promise<QrEntry> {
  return judgeEntry(await findEventByToken(token));
}
