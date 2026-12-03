import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { maybeSingle, eq, select, createServiceClient: vi.fn(() => ({ from })) };
});
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mocks.createServiceClient }));

import { findEventByToken, resolveQrToken } from "./public";
import { generateQrToken } from "./token";

const token = generateQrToken();
const row = {
  id: "event-1",
  name: "송년 연회",
  event_date: "2027-01-10",
  work_place: "호텔식음료팀 연회장",
  work_task: "홀서빙",
  status: "open",
};

beforeEach(() => {
  vi.clearAllMocks();
  // 서울 기준 행사일 정오
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-10T12:00:00+09:00"));
  mocks.maybeSingle.mockResolvedValue({ data: row, error: null });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("resolveQrToken", () => {
  it("open 행사는 안내에 필요한 값만 돌려준다", async () => {
    expect(await resolveQrToken(token)).toEqual({
      state: "ready",
      event: {
        name: "송년 연회",
        eventDate: "2027-01-10",
        workPlace: "호텔식음료팀 연회장",
        workTask: "홀서빙",
      },
    });
    expect(mocks.select).toHaveBeenCalledWith(
      "id, name, event_date, work_place, work_task, status",
    );
    expect(mocks.eq).toHaveBeenCalledWith("qr_token", token);
  });

  it.each([
    ["draft", "not_open"],
    ["closed", "closed"],
  ])("%s 행사는 %s이고 행사 정보를 주지 않는다", async (status, state) => {
    mocks.maybeSingle.mockResolvedValue({ data: { ...row, status }, error: null });
    expect(await resolveQrToken(token)).toEqual({ state });
  });

  // 서울 자정은 UTC 15:00 이다.
  it.each([
    ["2027-01-09T14:59:59Z", "date_mismatch"],
    ["2027-01-09T15:00:00Z", "ready"],
    ["2027-01-10T14:59:59Z", "ready"],
    ["2027-01-10T15:00:00Z", "date_mismatch"],
  ])("서버 시각 %s 에는 %s", async (now, state) => {
    vi.setSystemTime(new Date(now));
    expect((await resolveQrToken(token)).state).toBe(state);
  });

  it("근무일이 다르면 행사 정보를 주지 않는다", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { ...row, event_date: "2027-01-11" }, error: null });
    expect(await resolveQrToken(token)).toEqual({ state: "date_mismatch" });
  });

  it("종료 상태는 근무일보다 먼저 판정한다", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: { ...row, status: "closed", event_date: "2027-01-11" },
      error: null,
    });
    expect(await resolveQrToken(token)).toEqual({ state: "closed" });
  });

  it("없는 토큰(재발급 전 토큰 포함)은 invalid", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await resolveQrToken(token)).toEqual({ state: "invalid" });
  });

  it("요청마다 다시 조회한다", async () => {
    await resolveQrToken(token);
    mocks.maybeSingle.mockResolvedValue({ data: { ...row, status: "closed" }, error: null });
    expect(await resolveQrToken(token)).toEqual({ state: "closed" });
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(2);
  });

  it.each(["", "abc", "a".repeat(44), `${"a".repeat(42)}!`])(
    "형식이 다른 토큰 %j 은 DB에 접근하지 않는다",
    async (value) => {
      expect(await resolveQrToken(value)).toEqual({ state: "invalid" });
      expect(mocks.createServiceClient).not.toHaveBeenCalled();
    },
  );

  it("조회 실패는 DB 문구 없이 throw", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { message: "db detail" } });
    await expect(resolveQrToken(token)).rejects.toThrow("행사를 확인하지 못했습니다.");
  });
});

describe("findEventByToken", () => {
  it("상태와 근무일에 상관없이 행사를 돌려준다", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: { ...row, status: "closed", event_date: "2020-01-01" },
      error: null,
    });
    expect(await findEventByToken(token)).toEqual({
      id: "event-1",
      name: "송년 연회",
      eventDate: "2020-01-01",
      workPlace: "호텔식음료팀 연회장",
      workTask: "홀서빙",
      status: "closed",
    });
  });

  it("형식이 다르면 DB에 접근하지 않고 null", async () => {
    expect(await findEventByToken("abc")).toBeNull();
    expect(mocks.createServiceClient).not.toHaveBeenCalled();
  });
});
