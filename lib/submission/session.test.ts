import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TokenEvent } from "@/lib/events/public";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const results: Record<string, { data: unknown; error: unknown }> = {};
  const from = vi.fn((table: string) => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => results[table] }) }),
  }));
  return {
    jar,
    results,
    from,
    set: vi.fn((name: string, value: string, options: unknown) => {
      void options;
      jar.set(name, value);
    }),
    redirect: vi.fn((path: string) => {
      throw new Error(`REDIRECT ${path}`);
    }),
    findEventByToken: vi.fn(),
  };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      mocks.jar.has(name) ? { name, value: mocks.jar.get(name)! } : undefined,
    set: mocks.set,
  }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/events/public", () => ({ findEventByToken: mocks.findEventByToken }));

import {
  advanceSubmitSession,
  completeSubmitSession,
  endSubmitSession,
  issueSubmitSession,
  requireSubmitSession,
} from "./session";
import { verifySubmitSession } from "./session-token";

const token = "t".repeat(43);
const event: TokenEvent = {
  id: "event-1",
  name: "송년 연회",
  eventDate: "2027-01-10",
  workPlace: "연회장",
  workTask: "홀서빙",
  status: "open",
};
const cookie = () => verifySubmitSession(mocks.jar.get("submit_session"));

function shiftIs(status: string, hasConsent: boolean, eventId = "event-1") {
  mocks.results.shifts = { data: { event_id: eventId, status }, error: null };
  mocks.results.consents = { data: hasConsent ? { id: "c" } : null, error: null };
}

async function startWithShift() {
  await issueSubmitSession(token, "event-1");
  await advanceSubmitSession(token, "shift-1");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.jar.clear();
  process.env.SUBMIT_SESSION_SECRET = randomBytes(32).toString("base64");
  mocks.findEventByToken.mockResolvedValue(event);
  shiftIs("pending", false);
});

describe("세션 쿠키", () => {
  it("QR 주소 경로에 한정한 httpOnly 쿠키를 60분 발급한다", async () => {
    await issueSubmitSession(token, "event-1");
    expect(mocks.set).toHaveBeenCalledWith("submit_session", expect.any(String), {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: `/w/${token}`,
      maxAge: 3600,
    });
    expect(cookie()).toMatchObject({ eid: "event-1" });
  });

  it("근무 건을 연결해도 만료 시각과 식별자는 그대로다", async () => {
    await issueSubmitSession(token, "event-1");
    const before = cookie()!;
    expect(await advanceSubmitSession(token, "shift-1")).toBe(true);
    expect(cookie()).toEqual({ ...before, shiftId: "shift-1" });
  });

  it("세션이 없으면 근무 건을 연결하지 않는다", async () => {
    expect(await advanceSubmitSession(token, "shift-1")).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
  });
});

describe("완료한 세션", () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ["남은 시간이 길면 줄이고", 1],
    ["만료 직전이면 늘린다", 59],
  ])("%s 지금부터 10분으로 다시 발급한다", async (_, minutes) => {
    vi.useFakeTimers({ now: new Date("2027-01-10T00:00:00Z") });
    await startWithShift();
    const before = cookie()!;
    vi.advanceTimersByTime(minutes * 60 * 1000);
    await completeSubmitSession(token);
    expect(cookie()).toEqual({ ...before, exp: Math.floor(Date.now() / 1000) + 600 });
    expect(mocks.set).toHaveBeenLastCalledWith("submit_session", expect.any(String), {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: `/w/${token}`,
      maxAge: 600,
    });
  });

  it.each([false, true])("근무 건이 없으면(세션 있음: %s) 쿠키를 쓰지 않는다", async (issued) => {
    if (issued) await issueSubmitSession(token, "event-1");
    mocks.set.mockClear();
    await completeSubmitSession(token);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("종료하면 같은 path 의 쿠키를 비워 더는 열 수 없다", async () => {
    await startWithShift();
    shiftIs("submitted", true);
    await endSubmitSession(token);
    expect(mocks.set).toHaveBeenLastCalledWith(
      "submit_session",
      "",
      expect.objectContaining({ path: `/w/${token}`, maxAge: 0 }),
    );
    expect(await requireSubmitSession(token, "done")).toEqual({ ok: false, reason: "expired" });
  });
});

describe("requireSubmitSession", () => {
  it("없는 토큰은 invalid", async () => {
    mocks.findEventByToken.mockResolvedValue(null);
    expect(await requireSubmitSession(token, "info")).toEqual({ ok: false, reason: "invalid" });
  });

  it.each([undefined, "garbage"])("쿠키 %j 는 expired", async (value) => {
    if (value) mocks.jar.set("submit_session", value);
    expect(await requireSubmitSession(token, "info")).toEqual({ ok: false, reason: "expired" });
  });

  it("다른 행사의 세션은 거부한다", async () => {
    await issueSubmitSession(token, "event-2");
    expect(await requireSubmitSession(token, "info")).toEqual({ ok: false, reason: "expired" });
  });

  it("근무 건이 없으면 info 만 열고, 건너뛰면 info 로 보낸다", async () => {
    await issueSubmitSession(token, "event-1");
    expect(await requireSubmitSession(token, "info")).toEqual({
      ok: true,
      eventId: "event-1",
      sid: expect.any(String),
    });
    expect(mocks.from).not.toHaveBeenCalled();
    for (const step of ["consent", "contract", "done"] as const) {
      await expect(requireSubmitSession(token, step)).rejects.toThrow(`REDIRECT /w/${token}/info`);
    }
  });

  it("단계는 DB 상태를 따르고 뒤로 가기는 허용한다", async () => {
    await startWithShift();
    expect(await requireSubmitSession(token, "info")).toMatchObject({ ok: true, shiftId: "shift-1" });
    await expect(requireSubmitSession(token, "contract")).rejects.toThrow(`/w/${token}/consent`);
    shiftIs("pending", true);
    expect(await requireSubmitSession(token, "contract")).toMatchObject({ ok: true });
  });

  it("제출을 마치면 완료 화면만 열리고, 행사가 끝나도 볼 수 있다", async () => {
    await startWithShift();
    shiftIs("submitted", true);
    mocks.findEventByToken.mockResolvedValue({ ...event, status: "closed" });
    expect(await requireSubmitSession(token, "done")).toMatchObject({ ok: true });
    await expect(requireSubmitSession(token, "info")).rejects.toThrow(`/w/${token}/done`);
  });

  it.each([
    ["draft", "not_open"],
    ["closed", "closed"],
  ])("진행 중에 행사가 %s 가 되면 %s", async (status, reason) => {
    await issueSubmitSession(token, "event-1");
    mocks.findEventByToken.mockResolvedValue({ ...event, status });
    expect(await requireSubmitSession(token, "info")).toEqual({ ok: false, reason });
  });

  it("근무일이 지나도 이미 발급한 세션은 유지한다", async () => {
    await issueSubmitSession(token, "event-1");
    mocks.findEventByToken.mockResolvedValue({ ...event, eventDate: "2000-01-01" });
    expect(await requireSubmitSession(token, "info")).toMatchObject({ ok: true });
  });

  it("폐기된 근무 건은 expired", async () => {
    await startWithShift();
    mocks.results.shifts = { data: null, error: null };
    expect(await requireSubmitSession(token, "consent")).toEqual({ ok: false, reason: "expired" });
  });

  it("다른 행사의 근무 건은 expired", async () => {
    await startWithShift();
    shiftIs("pending", false, "event-2");
    expect(await requireSubmitSession(token, "consent")).toEqual({ ok: false, reason: "expired" });
  });

  it.each(["shifts", "consents"])("%s 조회 실패는 throw", async (table) => {
    await startWithShift();
    mocks.results[table] = { data: null, error: { message: "db detail" } };
    await expect(requireSubmitSession(token, "info")).rejects.toThrow("확인하지 못했습니다.");
  });
});
