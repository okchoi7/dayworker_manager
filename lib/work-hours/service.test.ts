import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/types/database";
import { saveShiftHours } from "./service";

const ID = "00000000-0000-4000-8000-000000000001";
const row = {
  shiftId: ID,
  updatedAt: "2026-12-03T06:00:00.123456+00:00",
  actualStart: "18:00",
  actualEnd: "02:00",
  breakMinutes: 60,
};

function fakeClient(
  rpcResult: { data?: unknown; error: unknown },
  readResult: { data: unknown; error: unknown } = {
    data: [{ id: ID, work_date: "2026-12-31" }],
    error: null,
  },
) {
  const inFilter = vi.fn().mockResolvedValue(readResult);
  const rpc = vi.fn().mockResolvedValue(rpcResult);
  const client = { from: () => ({ select: () => ({ in: inFilter }) }), rpc };
  return { client: client as unknown as SupabaseClient<Database>, rpc };
}

describe("saveShiftHours", () => {
  it("DB 근무일로 한국 시간 timestamptz를 만들고 화면의 updatedAt을 그대로 넘긴다", async () => {
    const { client, rpc } = fakeClient({ data: 1, error: null });
    expect(await saveShiftHours(client, { rows: [row] })).toEqual({ ok: true, data: { saved: 1 } });
    expect(rpc).toHaveBeenCalledWith("save_shift_hours", {
      p_rows: [
        {
          shift_id: ID,
          updated_at: row.updatedAt,
          actual_start: "2026-12-31T18:00:00+09:00",
          actual_end: "2027-01-01T02:00:00+09:00",
          break_minutes: 60,
        },
      ],
    });
  });

  it("없는 근무 건이 있으면 저장하지 않고 CONFLICT", async () => {
    const { client, rpc } = fakeClient({ data: 1, error: null }, { data: [], error: null });
    expect(await saveShiftHours(client, { rows: [row] })).toMatchObject({
      error: { code: "CONFLICT" },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("조회 실패는 INTERNAL", async () => {
    const { client } = fakeClient({ error: null }, { data: null, error: { message: "x" } });
    expect(await saveShiftHours(client, { rows: [row] })).toMatchObject({
      error: { code: "INTERNAL" },
    });
  });

  it.each([
    [{ message: "SHIFT_CHANGED" }, "CONFLICT"],
    [{ message: "EVENT_NOT_CLOSED" }, "INVALID_STATE"],
    [{ message: "PAYROLL_WEEK_CLOSED" }, "LOCKED"],
    [{ message: "SHIFT_INVALID_STATUS_TRANSITION" }, "INVALID_STATE"],
    [{ message: "SHIFT_HOURS_INVALID" }, "VALIDATION"],
    [{ message: "SHIFT_FORBIDDEN", code: "42501" }, "FORBIDDEN"],
    [{ message: "relation does not exist" }, "INTERNAL"],
  ])("%j -> %s", async (error, code) => {
    const { client } = fakeClient({ data: null, error });
    const result = await saveShiftHours(client, { rows: [row] });
    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(JSON.stringify(result)).not.toContain("relation");
  });
});
