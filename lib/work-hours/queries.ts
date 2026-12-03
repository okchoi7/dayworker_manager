import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { EventStatus, ShiftStatus } from "@/lib/domain/status";
import { weekRangeOf, type WeekRange } from "@/lib/payroll/week";
import { maskPhone } from "@/lib/security/mask";
import type { Database } from "@/lib/types/database";

// 근무시간 입력 화면용 조회. client는 로그인한 banquet/admin의 클라이언트이며 RLS가 적용된다.
// 연락처 원문은 여기서 마스킹하고 밖으로 내보내지 않는다.

type Client = SupabaseClient<Database>;

export const EVENT_OPTIONS_LIMIT = 100;
export const WORK_HOURS_LIMIT = 500;

/** week_closed 가 우선한다. */
export type ReadOnlyReason = "week_closed" | "event_not_closed";

export type WorkHoursRow = {
  id: string;
  updatedAt: string;
  name: string;
  /** 마스킹한 값 */
  phone: string;
  eventId: string;
  eventName: string;
  workDate: string;
  status: Exclude<ShiftStatus, "pending">;
  /** 한국 시간 HH:mm */
  plannedStart: string;
  plannedEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  breakMinutes: number | null;
  readOnlyReason: ReadOnlyReason | null;
};

const SHIFT_COLUMNS =
  "id, updated_at, work_date, status, planned_start, planned_end, actual_start, actual_end, break_minutes, event_id, events(name, status), workers(name, phone)";

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const toClock = (value: string) => clock.format(new Date(value));
const toClockOrNull = (value: string | null) => (value === null ? null : toClock(value));

/** 서명 전 임시(pending) 건을 뺀 근무 건 조회. 필터는 호출부에서 붙인다. */
function shiftQuery(client: Client) {
  return client
    .from("shifts")
    .select(SHIFT_COLUMNS)
    .neq("status", "pending")
    .order("work_date")
    .order("id")
    .limit(WORK_HOURS_LIMIT + 1); // 잘렸는지 알기 위해 한 건 더 읽는다.
}

async function toRows(client: Client, result: Awaited<ReturnType<typeof shiftQuery>>) {
  if (result.error) throw new Error("근무자 목록을 불러오지 못했습니다.");
  const shifts = result.data.slice(0, WORK_HOURS_LIMIT);
  const closed = await closedWeeks(
    client,
    shifts.map((shift) => shift.work_date),
  );

  const rows: WorkHoursRow[] = shifts.map((shift) => {
    const inClosedWeek = closed.some(
      (week) => week.week_start <= shift.work_date && shift.work_date <= week.week_end,
    );
    const eventStatus: EventStatus = shift.events.status;
    return {
      id: shift.id,
      updatedAt: shift.updated_at,
      name: shift.workers.name,
      phone: maskPhone(shift.workers.phone),
      eventId: shift.event_id,
      eventName: shift.events.name,
      workDate: shift.work_date,
      status: shift.status as WorkHoursRow["status"],
      plannedStart: toClock(shift.planned_start),
      plannedEnd: toClock(shift.planned_end),
      actualStart: toClockOrNull(shift.actual_start),
      actualEnd: toClockOrNull(shift.actual_end),
      breakMinutes: shift.break_minutes,
      readOnlyReason: inClosedWeek
        ? "week_closed"
        : eventStatus !== "closed"
          ? "event_not_closed"
          : null,
    };
  });
  rows.sort(
    (a, b) =>
      a.workDate.localeCompare(b.workDate) ||
      a.eventName.localeCompare(b.eventName, "ko") ||
      a.name.localeCompare(b.name, "ko") ||
      a.id.localeCompare(b.id),
  );
  return { rows, truncated: result.data.length > WORK_HOURS_LIMIT };
}

/** 근무일들이 걸친 마감 주차. 연회 역할은 payroll_weeks 를 직접 조회할 수 없다. */
async function closedWeeks(client: Client, dates: string[]) {
  if (dates.length === 0) return [];
  const sorted = [...dates].sort();
  const { data, error } = await client.rpc("closed_week_ranges", {
    p_from: sorted[0],
    p_to: sorted[sorted.length - 1],
  });
  // 마감 여부를 모르면 입력 가능으로 보여 주지 않는다.
  if (error) throw new Error("마감 정보를 불러오지 못했습니다.");
  return data;
}

/** 조회 조건의 행사 선택 목록(행사일 최신순). */
export async function listEventOptions(client: Client) {
  const { data, error } = await client
    .from("events")
    .select("id, name, event_date, status")
    .order("event_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(EVENT_OPTIONS_LIMIT);
  if (error) throw new Error("행사 목록을 불러오지 못했습니다.");
  return data;
}

/** 없거나 id 형식이 아니면 null, 조회 실패는 throw. */
export async function listShiftsByEvent(client: Client, eventId: string) {
  if (!z.uuid().safeParse(eventId).success) return null;
  const { data: event, error } = await client
    .from("events")
    .select("id, name, event_date, status")
    .eq("id", eventId)
    .maybeSingle();
  if (error) throw new Error("행사를 불러오지 못했습니다.");
  if (!event) return null;

  const result = await shiftQuery(client).eq("event_id", eventId);
  return { event, ...(await toRows(client, result)) };
}

/** date가 속한 주(월~일)의 근무 건. date는 호출부에서 검증한 YYYY-MM-DD. */
export async function listShiftsByWeek(client: Client, date: string) {
  const week: WeekRange = weekRangeOf(date);
  const result = await shiftQuery(client).gte("work_date", week.start).lte("work_date", week.end);
  return { week, ...(await toRows(client, result)) };
}
