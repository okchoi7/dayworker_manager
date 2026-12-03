import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { toPlannedRange } from "@/lib/submission/planned-time";
import type { Database } from "@/lib/types/database";
import type { SaveShiftHoursInput } from "@/lib/validation/shift-hours";

// 근무시간 쓰기. client는 로그인한 banquet/admin의 클라이언트이며 RLS가 적용된다.
// 행사 종료, 마감 주차, 시간 범위, 입력자는 DB도 보장한다(20260101001500_shift_hours.sql).

type Client = SupabaseClient<Database>;
type DbError = { message: string; code?: string };

const changed = () =>
  fail("CONFLICT", "그 사이 근무 정보가 변경되었습니다. 최신 내용을 확인해 주세요.");
const internal = () => fail("INTERNAL", "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");

function dbFailure(error: DbError) {
  switch (error.message) {
    case "SHIFT_CHANGED":
      return changed();
    case "EVENT_NOT_CLOSED":
      return fail("INVALID_STATE", "종료한 행사만 근무시간을 입력할 수 있습니다.");
    case "PAYROLL_WEEK_CLOSED":
      return fail("LOCKED", "급여가 마감된 주차는 수정할 수 없습니다.");
    case "SHIFT_INVALID_STATUS_TRANSITION":
      return fail("INVALID_STATE", "근무시간을 입력할 수 없는 상태입니다.");
    case "SHIFT_HOURS_INVALID":
      return fail("VALIDATION", "근무시간과 휴게시간을 확인해 주세요.");
  }
  if (error.code === "42501") return fail("FORBIDDEN", "권한이 없습니다.");
  return internal();
}

/** 전부 저장하거나 하나도 저장하지 않는다. saved는 실제로 바뀐 건수. */
export async function saveShiftHours(
  client: Client,
  { rows }: SaveShiftHoursInput,
): Promise<ActionResult<{ saved: number }>> {
  // 날짜는 화면 값이 아니라 DB의 근무일을 쓴다.
  const { data: shifts, error: readError } = await client
    .from("shifts")
    .select("id, work_date")
    .in(
      "id",
      rows.map((row) => row.shiftId),
    );
  if (readError) return internal();
  const workDates = new Map(shifts.map((shift) => [shift.id, shift.work_date]));

  const payload = [];
  for (const row of rows) {
    const workDate = workDates.get(row.shiftId);
    if (!workDate) return changed();
    const range = toPlannedRange(workDate, row.actualStart, row.actualEnd);
    payload.push({
      shift_id: row.shiftId,
      updated_at: row.updatedAt,
      actual_start: range.start,
      actual_end: range.end,
      break_minutes: row.breakMinutes,
    });
  }

  const { data, error } = await client.rpc("save_shift_hours", { p_rows: payload });
  return error ? dbFailure(error) : ok({ saved: data });
}
