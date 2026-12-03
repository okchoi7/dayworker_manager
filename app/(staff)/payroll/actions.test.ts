import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStaffSession: vi.fn(),
  createClient: vi.fn(async () => ({})),
  refresh: vi.fn(),
  calculatePayrollWeek: vi.fn(),
  updatePayrollItem: vi.fn(),
  closePayrollWeek: vi.fn(),
  reopenPayrollWeek: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/auth/session", () => ({ getStaffSession: mocks.getStaffSession }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/payroll/service", () => ({
  calculatePayrollWeek: mocks.calculatePayrollWeek,
  updatePayrollItem: mocks.updatePayrollItem,
  closePayrollWeek: mocks.closePayrollWeek,
  reopenPayrollWeek: mocks.reopenPayrollWeek,
}));

import {
  calculatePayroll,
  closePayrollWeek,
  reopenPayrollWeek,
  updatePayrollItem,
} from "./actions";

const hr = { userId: "actor", role: "hr", isActive: true };
const week = { weekStart: "2026-11-09" };
const edit = {
  payrollItemId: "00000000-0000-4000-8000-000000000001",
  updatedAt: "2026-12-03T06:00:00.123456+00:00",
  basePay: 80000,
  weeklyHolidayPay: 0,
  nightPay: 0,
  overtimePay: 0,
  holidayPay: 0,
  deduction: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStaffSession.mockResolvedValue(hr);
  mocks.calculatePayrollWeek.mockResolvedValue({ ok: true });
  mocks.updatePayrollItem.mockResolvedValue({ ok: true });
});

describe("급여 Action", () => {
  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...hr, role: "banquet" }, "FORBIDDEN"],
    [{ ...hr, role: "finance" }, "FORBIDDEN"],
    [{ ...hr, isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, 저장하지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    expect(await calculatePayroll(week)).toMatchObject({ error: { code } });
    expect(await updatePayrollItem(edit)).toMatchObject({ error: { code } });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it.each(["hr", "admin"])("%s는 계산과 수정을 할 수 있다", async (role) => {
    mocks.getStaffSession.mockResolvedValue({ ...hr, role });
    expect(await calculatePayroll({ ...week, manualMode: "keep" })).toMatchObject({ ok: true });
    expect(await updatePayrollItem(edit)).toMatchObject({ ok: true });
    expect(mocks.calculatePayrollWeek).toHaveBeenCalledWith({}, { ...week, manualMode: "keep" });
    expect(mocks.updatePayrollItem).toHaveBeenCalledWith({}, edit);
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ weekStart: "2026-11-10" }],
    [{ weekStart: "2026-02-30" }],
    [{ ...week, manualMode: "all" }],
    [{}],
  ])("계산 입력 %j 은 VALIDATION", async (input) => {
    expect(await calculatePayroll(input)).toMatchObject({ error: { code: "VALIDATION" } });
    expect(mocks.calculatePayrollWeek).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...edit, deduction: -1 }],
    [{ ...edit, basePay: 1.5 }],
    [{ ...edit, basePay: 100_000_001 }],
    [{ ...edit, updatedAt: "어제" }],
  ])("수정 입력 %j 은 VALIDATION", async (input) => {
    expect(await updatePayrollItem(input)).toMatchObject({ error: { code: "VALIDATION" } });
    expect(mocks.updatePayrollItem).not.toHaveBeenCalled();
  });

  it.each([
    ["CONFLICT", 1],
    ["LOCKED", 1],
    ["VALIDATION", 0],
    ["INTERNAL", 0],
  ])("%s 결과의 화면 갱신 횟수 %i", async (code, times) => {
    mocks.calculatePayrollWeek.mockResolvedValue({ ok: false, error: { code, message: "" } });
    await calculatePayroll(week);
    expect(mocks.refresh).toHaveBeenCalledTimes(times);
  });
});

describe("마감 Action", () => {
  const close = { ...week, version: "a".repeat(64), acknowledgeMissing: false };
  const reopen = {
    payrollWeekId: "00000000-0000-4000-8000-000000000002",
    closedAt: "2026-12-03T06:00:00.123456+00:00",
    reason: "  금액 오류  ",
  };

  beforeEach(() => {
    mocks.closePayrollWeek.mockResolvedValue({ ok: true });
    mocks.reopenPayrollWeek.mockResolvedValue({ ok: true });
  });

  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...hr, role: "banquet" }, "FORBIDDEN"],
    [{ ...hr, role: "finance" }, "FORBIDDEN"],
    [{ ...hr, role: "admin", isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, 마감과 취소를 하지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    expect(await closePayrollWeek(close)).toMatchObject({ error: { code } });
    expect(await reopenPayrollWeek(reopen)).toMatchObject({ error: { code } });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("hr는 마감만 할 수 있고 취소는 거부한다", async () => {
    expect(await closePayrollWeek(close)).toMatchObject({ ok: true });
    expect(await reopenPayrollWeek(reopen)).toMatchObject({ error: { code: "FORBIDDEN" } });
    expect(mocks.closePayrollWeek).toHaveBeenCalledWith({}, close);
    expect(mocks.reopenPayrollWeek).not.toHaveBeenCalled();
  });

  it("admin은 사유의 앞뒤 공백을 지워 취소한다", async () => {
    mocks.getStaffSession.mockResolvedValue({ ...hr, role: "admin" });
    expect(await reopenPayrollWeek(reopen)).toMatchObject({ ok: true });
    expect(mocks.reopenPayrollWeek).toHaveBeenCalledWith({}, { ...reopen, reason: "금액 오류" });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ ...close, weekStart: "2026-11-10" }],
    [{ ...close, version: "abc" }],
    [{ ...week, version: close.version }],
  ])("마감 입력 %j 은 VALIDATION", async (input) => {
    expect(await closePayrollWeek(input)).toMatchObject({ error: { code: "VALIDATION" } });
    expect(mocks.closePayrollWeek).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...reopen, reason: "   " }],
    [{ ...reopen, reason: "가".repeat(501) }],
    [{ ...reopen, closedAt: "어제" }],
    [{ ...reopen, payrollWeekId: "1" }],
  ])("취소 입력 %j 은 VALIDATION", async (input) => {
    mocks.getStaffSession.mockResolvedValue({ ...hr, role: "admin" });
    expect(await reopenPayrollWeek(input)).toMatchObject({ error: { code: "VALIDATION" } });
    expect(mocks.reopenPayrollWeek).not.toHaveBeenCalled();
  });
});
