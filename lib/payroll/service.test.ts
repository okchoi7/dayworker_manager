import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/types/database";

const mocks = vi.hoisted(() => ({ loadPayrollSource: vi.fn() }));
vi.mock("./queries", () => ({
  loadPayrollSource: mocks.loadPayrollSource,
  payrollVersion: () => "v1",
}));

import {
  calculatePayrollWeek,
  closePayrollWeek,
  reopenPayrollWeek,
  updatePayrollItem,
} from "./service";

const ID = "00000000-0000-4000-8000-000000000001";
const UPDATED_AT = "2026-12-03T06:00:00.123456+00:00";

const source = () => ({
  status: "draft",
  shifts: [
    {
      id: ID,
      workerId: "w1",
      updatedAt: UPDATED_AT,
      status: "hours_entered",
      workDate: "2026-11-10",
      actualStart: "2026-11-10T09:00:00+09:00",
      actualEnd: "2026-11-10T18:00:00+09:00",
      breakMinutes: 60,
    },
  ],
  items: [],
  rates: {
    wageRates: [{ effective_from: "2026-01-01", hourly_wage: 10000 }],
    insuranceRates: [{ effective_from: "2026-01-01", rate: 0.009 }],
    holidays: new Set<string>(),
  },
});

beforeEach(() => {
  mocks.loadPayrollSource.mockReset().mockResolvedValue(source());
});

describe("calculatePayrollWeek", () => {
  const run = (rpcResult: { data?: unknown; error: unknown }) => {
    const rpc = vi.fn().mockResolvedValue(rpcResult);
    const client = { rpc } as unknown as SupabaseClient<Database>;
    return { rpc, result: calculatePayrollWeek(client, { weekStart: "2026-11-09" }) };
  };

  it("DB 자료로 계산해 근무 건 버전과 함께 저장한다", async () => {
    const { rpc, result } = run({ data: { saved: 1, kept: 0 }, error: null });
    expect(await result).toEqual({ ok: true, data: { saved: 1, kept: 0 } });
    expect(rpc).toHaveBeenCalledWith("save_payroll_calculation", {
      p_week_start: "2026-11-09",
      p_shifts: [{ shift_id: ID, updated_at: UPDATED_AT }],
      p_items: [
        expect.objectContaining({
          worker_id: "w1",
          day_hours: 8,
          base_pay: 80000,
          gross_pay: 80000,
          employment_insurance: 720,
          applied_wage: 10000,
          applied_ins_rate: 0.009,
        }),
      ],
      p_manual_mode: null,
    });
  });

  it.each([
    [{ status: "closed" }, "LOCKED"],
    [{ shifts: [] }, "INVALID_STATE"],
    [{ rates: { wageRates: [], insuranceRates: [], holidays: new Set() } }, "INVALID_STATE"],
  ])("%j 이면 저장하지 않고 %s", async (over, code) => {
    mocks.loadPayrollSource.mockResolvedValue({ ...source(), ...over });
    const { rpc, result } = run({ error: null });
    expect(await result).toMatchObject({ ok: false, error: { code } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("조회 실패는 INTERNAL", async () => {
    mocks.loadPayrollSource.mockRejectedValue(new Error("x"));
    expect(await run({ error: null }).result).toMatchObject({ error: { code: "INTERNAL" } });
  });

  it.each([
    [{ message: "PAYROLL_SOURCE_CHANGED" }, "CONFLICT"],
    [{ message: "PAYROLL_MANUAL_ITEMS" }, "CONFLICT"],
    [{ message: "PAYROLL_WEEK_CLOSED" }, "LOCKED"],
    [{ message: "PAYROLL_NO_SHIFTS" }, "INVALID_STATE"],
    [{ message: "PAYROLL_FORBIDDEN", code: "42501" }, "FORBIDDEN"],
    [{ message: "relation does not exist" }, "INTERNAL"],
  ])("%j -> %s", async (error, code) => {
    const result = await run({ data: null, error }).result;
    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(JSON.stringify(result)).not.toContain("relation");
  });

  it("차인지급액이 음수인 근로자를 알려 준다", async () => {
    const error = { message: "PAYROLL_NEGATIVE_NET", details: "w1" };
    expect(await run({ data: null, error }).result).toMatchObject({
      error: { code: "VALIDATION", fieldErrors: { workerId: ["w1"] } },
    });
  });
});

describe("updatePayrollItem", () => {
  const stored = {
    updated_at: UPDATED_AT,
    base_pay: 80000,
    weekly_holiday_pay: 0,
    night_pay: 0,
    overtime_pay: 0,
    holiday_pay: 0,
    applied_ins_rate: 0.009,
    is_manually_edited: false,
  };
  const input = {
    payrollItemId: ID,
    updatedAt: UPDATED_AT,
    basePay: 80000,
    weeklyHolidayPay: 0,
    nightPay: 0,
    overtimePay: 0,
    holidayPay: 0,
    deduction: 3000,
  };

  function fakeClient({
    item = stored as object | null,
    written = { data: [{ id: ID }] as unknown, error: null as unknown },
  } = {}) {
    const select = vi.fn().mockResolvedValue(written);
    const eqVersion = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq: () => ({ eq: eqVersion }) }));
    const client = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: item, error: null }) }) }),
        update,
      }),
    };
    return { client: client as unknown as SupabaseClient<Database>, update, eqVersion };
  }

  it("예수금만 바꾸면 수기 수정으로 표시하지 않고 차인지급액을 다시 만든다", async () => {
    const { client, update, eqVersion } = fakeClient();
    expect(await updatePayrollItem(client, input)).toMatchObject({ ok: true });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        gross_pay: 80000,
        employment_insurance: 720,
        deduction: 3000,
        net_pay: 76280,
        is_manually_edited: false,
      }),
    );
    expect(eqVersion).toHaveBeenCalledWith("updated_at", UPDATED_AT);
  });

  it("급여 항목을 바꾸면 수기 수정으로 표시하고 고용보험을 다시 계산한다", async () => {
    const { client, update } = fakeClient();
    await updatePayrollItem(client, { ...input, nightPay: 5000, deduction: 0 });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        gross_pay: 85000,
        employment_insurance: 765,
        net_pay: 84235,
        is_manually_edited: true,
      }),
    );
  });

  it("이미 수기 수정한 항목은 표시를 유지한다", async () => {
    const { client, update } = fakeClient({ item: { ...stored, is_manually_edited: true } });
    await updatePayrollItem(client, input);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ is_manually_edited: true }));
  });

  it("차인지급액이 음수면 저장하지 않는다", async () => {
    const { client, update } = fakeClient();
    expect(await updatePayrollItem(client, { ...input, deduction: 79281 })).toMatchObject({
      error: { code: "VALIDATION" },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    [null, "NOT_FOUND"],
    [{ ...stored, updated_at: "2026-12-03T07:00:00+00:00" }, "CONFLICT"],
  ])("읽은 항목이 %j 이면 %s", async (item, code) => {
    const { client, update } = fakeClient({ item });
    expect(await updatePayrollItem(client, input)).toMatchObject({ error: { code } });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    [{ data: [], error: null }, "CONFLICT"],
    [{ data: null, error: { message: "PAYROLL_WEEK_CLOSED" } }, "LOCKED"],
  ])("저장 결과 %j -> %s", async (written, code) => {
    const { client } = fakeClient({ written });
    expect(await updatePayrollItem(client, input)).toMatchObject({ error: { code } });
  });
});

describe("closePayrollWeek", () => {
  // source() 의 근무 건(8시간, 시급 10,000원)을 계산한 저장값
  const item = {
    id: "i1",
    worker_id: "w1",
    updated_at: UPDATED_AT,
    day_hours: 8,
    night_hours: 0,
    overtime_hours: 0,
    holiday_hours: 0,
    base_pay: 80000,
    weekly_holiday_pay: 0,
    night_pay: 0,
    overtime_pay: 0,
    holiday_pay: 0,
    gross_pay: 80000,
    employment_insurance: 720,
    deduction: 0,
    net_pay: 79280,
    applied_wage: 10000,
    applied_ins_rate: 0.009,
    is_manually_edited: false,
  };
  const calculated = () => {
    const base = source();
    return {
      ...base,
      shifts: [{ ...base.shifts[0], status: "calculated" }],
      missing: [] as { shiftId: string; updatedAt: string }[],
      items: [item],
    };
  };
  const input = { weekStart: "2026-11-09", version: "v1", acknowledgeMissing: false };

  const run = (
    over: object = {},
    rpcResult: { data?: unknown; error: unknown } = { data: { headcount: 1 }, error: null },
    request = input,
  ) => {
    mocks.loadPayrollSource.mockResolvedValue({ ...calculated(), ...over });
    const rpc = vi.fn().mockResolvedValue(rpcResult);
    const client = { rpc } as unknown as SupabaseClient<Database>;
    return { rpc, result: closePayrollWeek(client, request) };
  };

  it("확인한 근무 건과 항목 버전으로 마감한다", async () => {
    const { rpc, result } = run();
    expect(await result).toEqual({ ok: true, data: { headcount: 1 } });
    expect(rpc).toHaveBeenCalledWith("close_payroll_week", {
      p_week_start: "2026-11-09",
      p_shifts: [{ shift_id: ID, updated_at: UPDATED_AT }],
      p_items: [{ item_id: "i1", updated_at: UPDATED_AT }],
    });
  });

  it("미입력 근무 건은 확인해야 마감하고 목록에 함께 보낸다", async () => {
    const missing = [{ shiftId: "m1", updatedAt: UPDATED_AT }];
    const first = run({ missing });
    expect(await first.result).toMatchObject({ error: { code: "INVALID_STATE" } });
    expect(first.rpc).not.toHaveBeenCalled();

    const second = run({ missing }, undefined, { ...input, acknowledgeMissing: true });
    expect(await second.result).toMatchObject({ ok: true });
    expect(second.rpc.mock.calls[0][1].p_shifts).toContainEqual({
      shift_id: "m1",
      updated_at: UPDATED_AT,
    });
  });

  it("수기 수정 건은 근무 정보가 달라도 마감한다", async () => {
    const manual = { ...item, is_manually_edited: true, day_hours: 7, base_pay: 90000 };
    expect(await run({ items: [manual] }).result).toMatchObject({ ok: true });
  });

  it.each([
    ["이미 마감", { status: "closed" }, "LOCKED"],
    ["주차 없음", { status: "none" }, "INVALID_STATE"],
    ["저장 항목 없음", { items: [] }, "INVALID_STATE"],
    ["반영 안 한 근무 건", { shifts: source().shifts }, "INVALID_STATE"],
    ["저장값이 계산값과 다름", { items: [{ ...item, base_pay: 1 }] }, "INVALID_STATE"],
    [
      "수기 수정 건의 반영 안 한 근무 건",
      { shifts: source().shifts, items: [{ ...item, is_manually_edited: true }] },
      "INVALID_STATE",
    ],
  ])("%s 이면 마감하지 않고 %s", async (_, over, code) => {
    const { rpc, result } = run(over);
    expect(await result).toMatchObject({ ok: false, error: { code } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("화면에서 본 자료와 다르면 CONFLICT", async () => {
    const { rpc, result } = run({}, undefined, { ...input, version: "v0" });
    expect(await result).toMatchObject({ error: { code: "CONFLICT" } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["PAYROLL_SOURCE_CHANGED", "CONFLICT"],
    ["PAYROLL_WEEK_CLOSED", "LOCKED"],
    ["PAYROLL_NOT_CALCULATED", "INVALID_STATE"],
    ["PAYROLL_RECALC_REQUIRED", "INVALID_STATE"],
  ])("%s -> %s", async (message, code) => {
    const { result } = run({}, { data: null, error: { message } });
    expect(await result).toMatchObject({ error: { code } });
  });
});

describe("reopenPayrollWeek", () => {
  const input = { payrollWeekId: ID, closedAt: UPDATED_AT, reason: "금액 오류" };
  const run = (rpcResult: { data?: unknown; error: unknown }) => {
    const rpc = vi.fn().mockResolvedValue(rpcResult);
    const client = { rpc } as unknown as SupabaseClient<Database>;
    return { rpc, result: reopenPayrollWeek(client, input) };
  };

  it("화면에서 본 마감 시각과 사유로 취소한다", async () => {
    const { rpc, result } = run({ data: { reverted: 2 }, error: null });
    expect(await result).toEqual({ ok: true, data: { reverted: 2 } });
    expect(rpc).toHaveBeenCalledWith("reopen_payroll_week", {
      p_week_id: ID,
      p_closed_at: UPDATED_AT,
      p_reason: "금액 오류",
    });
  });

  it.each([
    [{ message: "PAYROLL_NOT_CLOSED" }, "INVALID_STATE"],
    [{ message: "PAYROLL_SOURCE_CHANGED" }, "CONFLICT"],
    [{ message: "PAYROLL_REOPEN_REASON_REQUIRED" }, "VALIDATION"],
    [{ message: "PAYROLL_FORBIDDEN", code: "42501" }, "FORBIDDEN"],
  ])("%j -> %s", async (error, code) => {
    expect(await run({ data: null, error }).result).toMatchObject({ error: { code } });
  });
});
