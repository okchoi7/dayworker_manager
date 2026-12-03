import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { canTransitionEvent } from "@/lib/domain/status";
import type { Database } from "@/lib/types/database";
import type {
  EventInput,
  EventStatusInput,
  ReissueQrInput,
  UpdateEventInput,
} from "@/lib/validation/event";
import { generateQrToken } from "./token";

// 행사 쓰기. client는 로그인한 banquet/admin의 클라이언트이며 RLS가 적용된다.
// 상태 전환, 제출 후 수정 잠금, created_by는 DB 트리거도 보장한다(20260101000700_event_guards.sql).

type Client = SupabaseClient<Database>;
type DbError = { message: string; code?: string };

const invalidTransition = () => fail("INVALID_STATE", "허용되지 않는 상태 변경입니다.");

function dbFailure(error: DbError) {
  switch (error.message) {
    case "EVENT_INVALID_TRANSITION":
      return invalidTransition();
    case "EVENT_HAS_SUBMISSIONS":
      return fail("LOCKED", "제출한 근무자가 있어 일자, 근무장소, 업무는 변경할 수 없습니다.");
  }
  if (error.code === "42501") return fail("FORBIDDEN", "권한이 없습니다.");
  return fail("INTERNAL", "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

function columns(input: EventInput) {
  return {
    name: input.name,
    event_date: input.eventDate,
    work_place: input.workPlace,
    work_task: input.workTask,
    expected_headcount: input.expectedHeadcount,
  };
}

export async function createEvent(
  client: Client,
  input: EventInput,
): Promise<ActionResult<{ id: string }>> {
  const { data, error } = await client
    .from("events")
    .insert({
      ...columns(input),
      status: "draft",
      qr_token: generateQrToken(),
      created_by: null, // 트리거가 로그인 사용자로 채운다
    })
    .select("id")
    .single();
  return error ? dbFailure(error) : ok({ id: data.id });
}

export async function updateEvent(client: Client, input: UpdateEventInput): Promise<ActionResult> {
  const { data, error } = await client
    .from("events")
    .update(columns(input))
    .eq("id", input.id)
    .eq("updated_at", input.updatedAt) // 낡은 화면이면 0건
    .select("id");
  if (error) return dbFailure(error);
  return data.length
    ? ok()
    : fail(
        "CONFLICT",
        "다른 곳에서 먼저 변경되어 저장하지 않았습니다. 최신 내용을 확인한 뒤 다시 수정해 주세요.",
      );
}

export async function changeEventStatus(
  client: Client,
  { id, from, to }: EventStatusInput,
): Promise<ActionResult> {
  if (!canTransitionEvent(from, to)) return invalidTransition();
  const { data, error } = await client
    .from("events")
    .update({ status: to })
    .eq("id", id)
    .eq("status", from) // 그 사이 다른 사용자가 바꿨으면 0건
    .select("id");
  if (error) return dbFailure(error);
  return data.length
    ? ok()
    : fail("CONFLICT", "행사 상태가 이미 변경되었습니다. 최신 상태를 확인해 주세요.");
}

/** 유출 대응. 이전 QR은 즉시 무효가 된다. 감사 로그는 DB 트리거가 남긴다. */
export async function reissueQrToken(
  client: Client,
  { id, updatedAt }: ReissueQrInput,
): Promise<ActionResult> {
  const { data, error } = await client
    .from("events")
    .update({ qr_token: generateQrToken() })
    .eq("id", id)
    .eq("updated_at", updatedAt) // 중복 클릭이나 낡은 화면이면 0건
    .select("id");
  if (error) return dbFailure(error);
  return data.length
    ? ok()
    : fail("CONFLICT", "행사 정보가 이미 변경되었습니다. 최신 QR을 확인해 주세요.");
}
