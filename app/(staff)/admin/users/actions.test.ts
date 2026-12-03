import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStaffSession: vi.fn(),
  createServiceClient: vi.fn(() => ({})),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/auth/session", () => ({ getStaffSession: mocks.getStaffSession }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mocks.createServiceClient }));
vi.mock("@/lib/users/service", () => ({ createUser: mocks.createUser, updateUser: mocks.updateUser }));

import { createStaffUser, updateStaffUser } from "./actions";

const admin = { userId: "actor", role: "admin", isActive: true };
const valid = { name: "홍길동", email: " A@Example.com ", role: "hr", password: "temp-pass-1" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createUser.mockResolvedValue({ ok: true, data: { userId: "u1" } });
});

describe("권한 확인", () => {
  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...admin, role: "hr" }, "FORBIDDEN"],
    [{ ...admin, role: null }, "FORBIDDEN"],
    [{ ...admin, isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, service role을 만들지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    for (const action of [createStaffUser, updateStaffUser]) {
      expect(await action(valid)).toMatchObject({ ok: false, error: { code } });
    }
    expect(mocks.createServiceClient).not.toHaveBeenCalled();
  });
});

describe("입력 검증", () => {
  beforeEach(() => mocks.getStaffSession.mockResolvedValue(admin));

  it("이메일을 정리해서 넘기고 actor는 세션에서 가져온다", async () => {
    await createStaffUser({ ...valid, actorId: "forged" });
    expect(mocks.createUser).toHaveBeenCalledWith(expect.anything(), "actor", {
      ...valid,
      email: "a@example.com",
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("잘못된 입력은 필드 오류를 돌려주고 비밀번호를 담지 않는다", async () => {
    const result = await createStaffUser({ name: " ", email: "x", role: "root", password: "short" });
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    if (!result.ok) {
      expect(Object.keys(result.error.fieldErrors ?? {}).sort()).toEqual(["email", "name", "password", "role"]);
    }
    expect(JSON.stringify(result)).not.toContain("short");
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
});
