import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStaffSession: vi.fn(),
  createClient: vi.fn(async () => ({})),
  refresh: vi.fn(),
  exportPaymentWeek: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/auth/session", () => ({ getStaffSession: mocks.getStaffSession }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/payments/export", () => ({ exportPaymentWeek: mocks.exportPaymentWeek }));

import { downloadPaymentExcel } from "./actions";

const finance = { userId: "actor", role: "finance", isActive: true };
const input = { weekStart: "2026-11-09", closedAt: "2026-11-20T01:00:00.123456+00:00" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStaffSession.mockResolvedValue(finance);
  mocks.exportPaymentWeek.mockResolvedValue({ ok: true });
});

describe("downloadPaymentExcel", () => {
  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...finance, role: "hr" }, "FORBIDDEN"],
    [{ ...finance, role: "banquet" }, "FORBIDDEN"],
    [{ ...finance, isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, 파일을 만들지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    expect(await downloadPaymentExcel(input)).toMatchObject({ error: { code } });
    expect(mocks.exportPaymentWeek).not.toHaveBeenCalled();
  });

  it.each(["finance", "admin"])("%s 는 내려받을 수 있고 화면을 갱신하지 않는다", async (role) => {
    mocks.getStaffSession.mockResolvedValue({ ...finance, role });
    expect(await downloadPaymentExcel(input)).toMatchObject({ ok: true });
    expect(mocks.exportPaymentWeek).toHaveBeenCalledWith({}, input, "actor");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it.each([
    [{}],
    [{ ...input, weekStart: "2026-02-30" }],
    [{ ...input, closedAt: "" }],
    [{ weekStart: input.weekStart }],
  ])("입력 %j 은 VALIDATION", async (value) => {
    expect(await downloadPaymentExcel(value)).toMatchObject({ error: { code: "VALIDATION" } });
    expect(mocks.exportPaymentWeek).not.toHaveBeenCalled();
  });

  it.each([
    ["CONFLICT", 1],
    ["INVALID_STATE", 1],
    ["INTERNAL", 0],
  ])("%s 실패의 화면 갱신 횟수는 %i", async (code, count) => {
    mocks.exportPaymentWeek.mockResolvedValue({ ok: false, error: { code, message: "x" } });
    await downloadPaymentExcel(input);
    expect(mocks.refresh).toHaveBeenCalledTimes(count);
  });
});
