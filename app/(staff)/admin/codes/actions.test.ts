import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStaffSession: vi.fn(),
  createClient: vi.fn(async () => ({})),
  refresh: vi.fn(),
  service: {
    createWageRate: vi.fn(),
    createInsuranceRate: vi.fn(),
    deleteRate: vi.fn(),
    createBank: vi.fn(),
    updateBank: vi.fn(),
    createHoliday: vi.fn(),
    deleteHoliday: vi.fn(),
    updateEmployerInfo: vi.fn(),
    updatePaymentMemo: vi.fn(),
  },
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/auth/session", () => ({ getStaffSession: mocks.getStaffSession }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/codes/service", () => mocks.service);

import * as actions from "./actions";

const admin = { userId: "actor", role: "admin", isActive: true };
const names = Object.keys(mocks.service) as (keyof typeof mocks.service)[];

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of Object.values(mocks.service)) fn.mockResolvedValue({ ok: true });
});

describe("권한 확인", () => {
  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...admin, role: "hr" }, "FORBIDDEN"],
    [{ ...admin, role: null }, "FORBIDDEN"],
    [{ ...admin, isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, 모든 Action이 DB에 접근하지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    for (const name of names) {
      expect(await actions[name]({})).toMatchObject({ ok: false, error: { code } });
      expect(mocks.service[name]).not.toHaveBeenCalled();
    }
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});

describe("입력 검증", () => {
  beforeEach(() => mocks.getStaffSession.mockResolvedValue(admin));

  it("빈 입력은 모든 Action이 VALIDATION", async () => {
    for (const name of names) {
      expect(await actions[name]({})).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
      expect(mocks.service[name]).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["createWageRate", { effectiveFrom: "2027-02-30", hourlyWage: "10900.5" }, ["effectiveFrom", "hourlyWage"]],
    ["createWageRate", { effectiveFrom: "2027-01-01", hourlyWage: "" }, ["hourlyWage"]],
    ["createInsuranceRate", { effectiveFrom: "2027-01-01", ratePercent: "" }, ["ratePercent"]],
    ["createInsuranceRate", { effectiveFrom: "2027-01-01", ratePercent: "0.9001" }, ["ratePercent"]],
    ["createInsuranceRate", { effectiveFrom: "2027-01-01", ratePercent: 101 }, ["ratePercent"]],
    ["createBank", { code: "12", name: " " }, ["code", "name"]],
    ["updatePaymentMemo", { memo: "가".repeat(21) }, ["memo"]],
  ] as const)("%s %j -> 필드 오류", async (name, input, fields) => {
    const result = await actions[name](input);
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    if (!result.ok) expect(Object.keys(result.error.fieldErrors ?? {}).sort()).toEqual([...fields]);
  });

  it.each(["", "  ", "abc", undefined])("숫자 칸이 %j이면 한국어 안내를 준다", async (value) => {
    const result = await actions.createWageRate({ effectiveFrom: "2027-01-01", hourlyWage: value });
    if (result.ok) throw new Error("실패해야 합니다");
    expect(result.error.fieldErrors?.hourlyWage?.[0]).toBe("시급을 입력해 주세요.");
  });

  it("문자열 숫자는 변환해 넘기고, 그 결과를 다시 보내도 같다", async () => {
    await actions.createInsuranceRate({ effectiveFrom: "2027-01-01", ratePercent: "0.9" });
    const parsed = { effectiveFrom: "2027-01-01", ratePercent: 0.9 };
    await actions.createInsuranceRate(parsed);
    expect(mocks.service.createInsuranceRate.mock.calls.map((c) => c[1])).toEqual([parsed, parsed]);
  });

  it("성공하면 화면을 갱신하고 실패하면 갱신하지 않는다", async () => {
    const input = { holidayDate: "2027-01-01", name: "신정" };
    await actions.createHoliday(input);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);

    mocks.service.createHoliday.mockResolvedValue({ ok: false, error: { code: "LOCKED", message: "x" } });
    expect(await actions.createHoliday(input)).toMatchObject({ ok: false, error: { code: "LOCKED" } });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
