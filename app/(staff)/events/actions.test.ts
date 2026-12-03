import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStaffSession: vi.fn(),
  createClient: vi.fn(async () => ({})),
  refresh: vi.fn(),
  service: {
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    changeEventStatus: vi.fn(),
    reissueQrToken: vi.fn(),
  },
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/auth/session", () => ({ getStaffSession: mocks.getStaffSession }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/events/service", () => mocks.service);

import * as actions from "./actions";

const ID = "00000000-0000-4000-8000-000000000000";
const banquet = { userId: "actor", role: "banquet", isActive: true };
const names = Object.keys(mocks.service) as (keyof typeof mocks.service)[];
const form = {
  name: "송년 연회",
  eventDate: "2027-01-10",
  workPlace: "호텔식음료팀 연회장",
  workTask: "홀서빙",
  expectedHeadcount: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of Object.values(mocks.service)) fn.mockResolvedValue({ ok: true });
  mocks.getStaffSession.mockResolvedValue(banquet);
});

describe("권한 확인", () => {
  it.each([
    [null, "UNAUTHENTICATED"],
    [{ ...banquet, role: "hr" }, "FORBIDDEN"],
    [{ ...banquet, role: "finance" }, "FORBIDDEN"],
    [{ ...banquet, role: null }, "FORBIDDEN"],
    [{ ...banquet, isActive: false }, "FORBIDDEN"],
  ])("세션 %j -> %s, 모든 Action이 DB에 접근하지 않는다", async (session, code) => {
    mocks.getStaffSession.mockResolvedValue(session);
    for (const name of names) {
      expect(await actions[name]({})).toMatchObject({ ok: false, error: { code } });
      expect(mocks.service[name]).not.toHaveBeenCalled();
    }
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it.each(["banquet", "admin"])("%s는 실행할 수 있다", async (role) => {
    mocks.getStaffSession.mockResolvedValue({ ...banquet, role });
    expect(await actions.createEvent(form)).toMatchObject({ ok: true });
  });
});

describe("입력 검증", () => {
  it("빈 입력은 모든 Action이 VALIDATION", async () => {
    for (const name of names) {
      expect(await actions[name]({})).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
      expect(mocks.service[name]).not.toHaveBeenCalled();
    }
  });

  it.each([
    [{ name: "   " }, "name"],
    [{ name: "가".repeat(101) }, "name"],
    [{ eventDate: "2027-02-30" }, "eventDate"],
    [{ workPlace: "" }, "workPlace"],
    [{ workTask: "" }, "workTask"],
    [{ expectedHeadcount: "-1" }, "expectedHeadcount"],
    [{ expectedHeadcount: "1.5" }, "expectedHeadcount"],
    [{ expectedHeadcount: "많음" }, "expectedHeadcount"],
  ])("%j -> %s 필드 오류", async (override, field) => {
    const result = await actions.createEvent({ ...form, ...override });
    if (result.ok) throw new Error("실패해야 합니다");
    expect(result.error.fieldErrors?.[field]).toBeDefined();
    expect(mocks.service.createEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["", null],
    [null, null],
    ["0", 0],
    [" 12 ", 12],
    [30, 30],
  ])("예상 인원 %j -> %j", async (value, expected) => {
    await actions.createEvent({ ...form, expectedHeadcount: value });
    expect(mocks.service.createEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ expectedHeadcount: expected }),
    );
  });

  it("qr_token, status, id 같은 추가 입력은 버린다", async () => {
    await actions.createEvent({ ...form, qr_token: "x", status: "open", id: ID });
    expect(Object.keys(mocks.service.createEvent.mock.calls[0][1]).sort()).toEqual(
      Object.keys(form).sort(),
    );
  });

  it("알 수 없는 상태는 VALIDATION", async () => {
    expect(await actions.changeEventStatus({ id: ID, from: "draft", to: "deleted" })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
  });
});

describe("QR 재발급 입력", () => {
  it("DB의 updated_at 형식을 그대로 받고 추가 입력은 버린다", async () => {
    const request = { id: ID, updatedAt: "2026-12-03T02:11:29.123456+00:00" };
    expect(await actions.reissueQrToken({ ...request, qr_token: "x" })).toMatchObject({ ok: true });
    expect(mocks.service.reissueQrToken).toHaveBeenCalledWith(expect.anything(), request);
  });
});

describe("행사 수정 입력", () => {
  it("화면에서 본 updated_at이 없으면 저장하지 않는다", async () => {
    expect(await actions.updateEvent({ ...form, id: ID })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
    expect(mocks.service.updateEvent).not.toHaveBeenCalled();
  });
});

describe("화면 갱신", () => {
  const change = { id: ID, from: "draft", to: "open" };

  it.each([
    [{ ok: true }, 1],
    [{ ok: false, error: { code: "CONFLICT", message: "" } }, 1],
    [{ ok: false, error: { code: "INTERNAL", message: "" } }, 0],
  ])("결과 %j -> refresh %i회", async (result, times) => {
    mocks.service.changeEventStatus.mockResolvedValue(result);
    await actions.changeEventStatus(change);
    expect(mocks.refresh).toHaveBeenCalledTimes(times);
  });
});
