import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/types/database";

type Client = SupabaseClient<Database>;

export const EVENTS_PAGE_SIZE = 20;

// qr_token은 QR 화면(getEventQr)에서만 읽는다.

/** 제출 인원: 서명 전 임시(pending) 건을 뺀 근무 건수. */
export async function countSubmissions(client: Client, eventId: string): Promise<number> {
  const { count, error } = await client
    .from("shifts")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .neq("status", "pending");
  if (error || count === null) throw new Error("제출 인원을 조회하지 못했습니다.");
  return count;
}

/** 행사일 최신순 목록. page는 1부터. 조회 실패는 throw. */
export async function listEvents(client: Client, page: number) {
  const from = (page - 1) * EVENTS_PAGE_SIZE;
  // 다음 페이지 유무를 알기 위해 한 건 더 읽는다.
  const { data, error } = await client
    .from("events")
    .select("id, name, event_date, expected_headcount, status")
    .order("event_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + EVENTS_PAGE_SIZE);
  if (error) throw new Error("행사 목록을 불러오지 못했습니다.");

  const events = await Promise.all(
    data.slice(0, EVENTS_PAGE_SIZE).map(async (event) => ({
      ...event,
      submissions: await countSubmissions(client, event.id),
    })),
  );
  return { events, hasNext: data.length > EVENTS_PAGE_SIZE };
}
export type EventListItem = Awaited<ReturnType<typeof listEvents>>["events"][number];

/** 수정 화면용. 없거나 id 형식이 아니면 null, 조회 실패는 throw. */
export async function getEvent(client: Client, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await client
    .from("events")
    .select("id, name, event_date, work_place, work_task, expected_headcount, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("행사를 불러오지 못했습니다.");
  return data;
}

/** QR 화면용. 없거나 id 형식이 아니면 null, 조회 실패는 throw. */
export async function getEventQr(client: Client, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await client
    .from("events")
    .select("id, name, event_date, work_place, status, qr_token, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("행사를 불러오지 못했습니다.");
  return data;
}
