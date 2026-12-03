import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/types/database";
import { listShiftsByEvent, listShiftsByWeek, WORK_HOURS_LIMIT } from "./queries";

const EVENT_ID = "00000000-0000-4000-8000-000000000000";

function shift(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    updated_at: "2026-12-03T06:00:00+00:00",
    work_date: "2026-11-10",
    status: "submitted",
    planned_start: "2026-11-10T09:00:00+00:00",
    planned_end: "2026-11-10T17:00:00+00:00",
    actual_start: null,
    actual_end: null,
    break_minutes: null,
    event_id: EVENT_ID,
    events: { name: "송년 연회", status: "closed" },
    workers: { name: "김가", phone: "010-1234-5678" },
    ...patch,
  };
}

/** 모든 필터를 이어 붙일 수 있고 await 하면 result를 돌려주는 조회 체인 */
function chain(result: unknown) {
  const query: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  for (const name of ["select", "neq", "eq", "gte", "lte", "order", "limit"]) {
    query[name] = vi.fn(() => query);
  }
  query.maybeSingle = vi.fn(() => Promise.resolve(result));
  return query as Record<string, ReturnType<typeof vi.fn>>;
}

function fakeClient(shifts: unknown[], weeks: unknown = { data: [], error: null }) {
  const events = chain({
    data: { id: EVENT_ID, name: "송년 연회", event_date: "2026-11-10", status: "closed" },
    error: null,
  });
  const shiftsQuery = chain({ data: shifts, error: null });
  const rpc = vi.fn().mockResolvedValue(weeks);
  const from = vi.fn((table: string) => (table === "events" ? events : shiftsQuery));
  return { client: { from, rpc } as unknown as SupabaseClient<Database>, rpc, shiftsQuery };
}

describe("listShiftsByEvent", () => {
  it("연락처는 마스킹하고 시각은 한국 시간으로 바꾼다", async () => {
    const { client, shiftsQuery } = fakeClient([
      shift("a", {
        status: "hours_entered",
        actual_start: "2026-11-10T09:30:00+00:00",
        actual_end: "2026-11-10T18:00:00+00:00",
        break_minutes: 45,
      }),
    ]);
    const result = await listShiftsByEvent(client, EVENT_ID);

    expect(result?.rows[0]).toMatchObject({
      phone: "010-****-5678",
      plannedStart: "18:00",
      plannedEnd: "02:00",
      actualStart: "18:30",
      actualEnd: "03:00",
      breakMinutes: 45,
      readOnlyReason: null,
    });
    expect(JSON.stringify(result)).not.toContain("1234-5678");
    expect(shiftsQuery.neq).toHaveBeenCalledWith("status", "pending");
    expect(shiftsQuery.eq).toHaveBeenCalledWith("event_id", EVENT_ID);
  });

  it("형식이 아닌 id는 조회하지 않고 null", async () => {
    const { client } = fakeClient([]);
    expect(await listShiftsByEvent(client, "abc")).toBeNull();
    expect(client.from).not.toHaveBeenCalled();
  });
});

describe("listShiftsByWeek", () => {
  it("주 범위로 조회하고 읽기 전용 사유를 정한다(마감 우선)", async () => {
    const open = { name: "송년 연회", status: "open" };
    const { client, rpc, shiftsQuery } = fakeClient(
      [
        shift("closed", { work_date: "2026-11-10", events: open }),
        shift("open", { work_date: "2026-11-14", events: open }),
        shift("ok", { work_date: "2026-11-15" }),
      ],
      { data: [{ week_start: "2026-11-09", week_end: "2026-11-10" }], error: null },
    );
    const result = await listShiftsByWeek(client, "2026-11-12");

    expect(result.week).toEqual({ start: "2026-11-09", end: "2026-11-15" });
    expect(shiftsQuery.gte).toHaveBeenCalledWith("work_date", "2026-11-09");
    expect(shiftsQuery.lte).toHaveBeenCalledWith("work_date", "2026-11-15");
    expect(rpc).toHaveBeenCalledWith("closed_week_ranges", { p_from: "2026-11-10", p_to: "2026-11-15" });
    expect(result.rows.map((row) => [row.id, row.readOnlyReason])).toEqual([
      ["closed", "week_closed"],
      ["open", "event_not_closed"],
      ["ok", null],
    ]);
  });

  it("마감 정보를 읽지 못하면 throw", async () => {
    const { client } = fakeClient([shift("a")], { data: null, error: { message: "x" } });
    await expect(listShiftsByWeek(client, "2026-11-12")).rejects.toThrow();
  });

  it("상한을 넘으면 잘라내고 알린다", async () => {
    const many = Array.from({ length: WORK_HOURS_LIMIT + 1 }, (_, i) => shift(String(i)));
    const { client } = fakeClient(many);
    const result = await listShiftsByWeek(client, "2026-11-12");
    expect(result.rows).toHaveLength(WORK_HOURS_LIMIT);
    expect(result.truncated).toBe(true);
  });
});
