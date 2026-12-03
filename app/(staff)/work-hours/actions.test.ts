import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStaffSession: vi.fn(),
  createClient: vi.fn(async () => ({})),
  viewSignedContract: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getStaffSession: mocks.getStaffSession }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/work-hours/contract", () => ({ viewSignedContract: mocks.viewSignedContract }));
vi.mock("@/lib/work-hours/service", () => ({ saveShiftHours: vi.fn() }));

import { viewContract } from "./actions";

const input = { shiftId: "00000000-0000-4000-8000-000000000001" };
const banquet = { userId: "actor", role: "banquet", isActive: true };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStaffSession.mockResolvedValue(banquet);
  mocks.viewSignedContract.mockResolvedValue({ ok: true });
});

describe("viewContract", () => {
  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...banquet, role: "hr" }, "FORBIDDEN"],
    [{ ...banquet, role: "finance" }, "FORBIDDEN"],
    [{ ...banquet, isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, 조회하지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    expect(await viewContract(input)).toMatchObject({ ok: false, error: { code } });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.viewSignedContract).not.toHaveBeenCalled();
  });

  it.each(["banquet", "admin"])("%s는 세션의 사용자로 열람한다", async (role) => {
    mocks.getStaffSession.mockResolvedValue({ ...banquet, role });
    // 입력에 섞인 actorId는 쓰지 않는다.
    expect(await viewContract({ ...input, actorId: "other" })).toMatchObject({ ok: true });
    expect(mocks.viewSignedContract).toHaveBeenCalledWith({}, { ...input, actorId: "actor" });
  });

  it("id 형식이 아니면 VALIDATION", async () => {
    expect(await viewContract({ shiftId: "1" })).toMatchObject({ error: { code: "VALIDATION" } });
    expect(mocks.viewSignedContract).not.toHaveBeenCalled();
  });
});
