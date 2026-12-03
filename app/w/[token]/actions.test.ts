import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
  after: vi.fn(),
  findEventByToken: vi.fn(),
  judgeEntry: vi.fn(),
  readSubmitState: vi.fn(),
  issueSubmitSession: vi.fn(),
  checkSubmitRate: vi.fn(),
  purgeExpiredPending: vi.fn(),
  requireSubmitSession: vi.fn(),
  advanceSubmitSession: vi.fn(),
  checkInfoSubmitRate: vi.fn(),
  saveWorkerInfo: vi.fn(),
  checkConsentSubmitRate: vi.fn(),
  saveConsent: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  // redirect 로 던진 오류만 다시 던진다.
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("REDIRECT")) throw error;
  },
}));
vi.mock("@/lib/submission/info", () => ({ saveWorkerInfo: mocks.saveWorkerInfo }));
vi.mock("@/lib/submission/consent", () => ({ saveConsent: mocks.saveConsent }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/events/public", () => ({
  findEventByToken: mocks.findEventByToken,
  judgeEntry: mocks.judgeEntry,
}));
vi.mock("@/lib/submission/session", () => ({
  readSubmitState: mocks.readSubmitState,
  issueSubmitSession: mocks.issueSubmitSession,
  requireSubmitSession: mocks.requireSubmitSession,
  advanceSubmitSession: mocks.advanceSubmitSession,
}));
vi.mock("@/lib/submission/rate-limit", () => ({
  checkInfoSubmitRate: mocks.checkInfoSubmitRate,
  checkConsentSubmitRate: mocks.checkConsentSubmitRate,
  checkSubmitRate: mocks.checkSubmitRate,
  getClientIp: () => "ip",
}));
vi.mock("@/lib/submission/purge", () => ({ purgeExpiredPending: mocks.purgeExpiredPending }));

import { startSubmission, submitConsent, submitWorkerInfo } from "./actions";

const token = "t".repeat(43);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findEventByToken.mockResolvedValue({ id: "event-1" });
  mocks.judgeEntry.mockReturnValue({ state: "ready" });
  mocks.readSubmitState.mockResolvedValue({ ok: false, reason: "expired" });
  mocks.checkSubmitRate.mockResolvedValue(true);
  mocks.purgeExpiredPending.mockResolvedValue(0);
});

const code = (value: string) => ({ ok: false, error: { code: value } });

describe("startSubmission", () => {
  it("세션을 발급하고 info 로 이동하며, 만료 건 정리는 응답 뒤로 미룬다", async () => {
    await expect(startSubmission(token)).rejects.toThrow(`REDIRECT /w/${token}/info`);
    expect(mocks.checkSubmitRate).toHaveBeenCalledWith("ip", "event-1");
    expect(mocks.issueSubmitSession).toHaveBeenCalledWith(token, "event-1");
    expect(mocks.purgeExpiredPending).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0][0]();
    expect(mocks.purgeExpiredPending).toHaveBeenCalled();
  });

  it("정리 실패는 삼키고 기록만 한다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.purgeExpiredPending.mockRejectedValue(new Error("실패"));
    await expect(startSubmission(token)).rejects.toThrow("REDIRECT");
    await expect(mocks.after.mock.calls[0][0]()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it.each(["invalid", "not_open", "closed", "date_mismatch"])(
    "%s 상태에서는 세션을 만들지 않는다",
    async (state) => {
      mocks.judgeEntry.mockReturnValue({ state });
      expect(await startSubmission(token)).toMatchObject(code("INVALID_STATE"));
      expect(mocks.checkSubmitRate).not.toHaveBeenCalled();
      expect(mocks.issueSubmitSession).not.toHaveBeenCalled();
    },
  );

  it("문자열이 아닌 토큰은 조회하지 않는다", async () => {
    expect(await startSubmission(123 as unknown as string)).toMatchObject(code("INVALID_STATE"));
    expect(mocks.findEventByToken).not.toHaveBeenCalled();
  });

  it("횟수를 넘으면 세션을 만들지 않는다", async () => {
    mocks.checkSubmitRate.mockResolvedValue(false);
    expect(await startSubmission(token)).toMatchObject(code("RATE_LIMITED"));
    expect(mocks.issueSubmitSession).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("진행 중인 세션은 횟수를 세지 않고 지금 단계로 보낸다", async () => {
    mocks.readSubmitState.mockResolvedValue({ ok: true, current: "contract" });
    await expect(startSubmission(token)).rejects.toThrow(`REDIRECT /w/${token}/contract`);
    expect(mocks.checkSubmitRate).not.toHaveBeenCalled();
    expect(mocks.issueSubmitSession).not.toHaveBeenCalled();
  });

  it("제출을 마친 세션이 있으면 새 세션을 만든다", async () => {
    mocks.readSubmitState.mockResolvedValue({ ok: true, current: "done" });
    await expect(startSubmission(token)).rejects.toThrow(`REDIRECT /w/${token}/info`);
    expect(mocks.issueSubmitSession).toHaveBeenCalled();
  });

  it("확인에 실패하면 INTERNAL 이고 통과시키지 않는다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.checkSubmitRate.mockRejectedValue(new Error("실패"));
    expect(await startSubmission(token)).toMatchObject(code("INTERNAL"));
    expect(mocks.issueSubmitSession).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    log.mockRestore();
  });
});

describe("submitWorkerInfo", () => {
  const input = {
    name: "홍길동",
    phone: "010-1234-5678",
    rrn: "900101-1234568",
    plannedStart: "09:00",
    plannedEnd: "18:00",
    bankId: "3f0c2b9e-6a1d-4c8e-9b7a-1d2e3f4a5b6c",
    accountNumber: "012-345-678901",
  };

  beforeEach(() => {
    mocks.findEventByToken.mockResolvedValue({ id: "event-1", eventDate: "2026-12-03" });
    mocks.requireSubmitSession.mockResolvedValue({
      ok: true,
      eventId: "event-1",
      sid: "sid-1",
      shiftId: "shift-0",
    });
    mocks.checkInfoSubmitRate.mockResolvedValue(true);
    mocks.saveWorkerInfo.mockResolvedValue({ ok: true, data: { shiftId: "shift-1" } });
    mocks.advanceSubmitSession.mockResolvedValue(true);
  });

  it("행사일을 근무일로 저장하고 세션에 근무 건을 연결한다. 응답에는 아무 값도 없다", async () => {
    const result = await submitWorkerInfo(token, { ...input, workDate: "2000-01-01" });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(mocks.requireSubmitSession).toHaveBeenCalledWith(token, "info");
    expect(mocks.checkInfoSubmitRate).toHaveBeenCalledWith("ip", "event-1", "sid-1");
    expect(mocks.saveWorkerInfo).toHaveBeenCalledWith({
      eventId: "event-1",
      workDate: "2026-12-03",
      prevShiftId: "shift-0",
      input: { ...input, accountNumber: "012345678901" },
    });
    expect(mocks.advanceSubmitSession).toHaveBeenCalledWith(token, "shift-1");
  });

  it("세션이 없으면 저장하지 않는다", async () => {
    mocks.requireSubmitSession.mockResolvedValue({ ok: false, reason: "expired" });
    expect(await submitWorkerInfo(token, input)).toMatchObject(code("INVALID_STATE"));
    expect(mocks.saveWorkerInfo).not.toHaveBeenCalled();
  });

  it("단계 redirect 는 그대로 통과시킨다", async () => {
    mocks.requireSubmitSession.mockRejectedValue(new Error("REDIRECT /done"));
    await expect(submitWorkerInfo(token, input)).rejects.toThrow("REDIRECT /done");
  });

  it("횟수를 넘으면 저장하지 않는다", async () => {
    mocks.checkInfoSubmitRate.mockResolvedValue(false);
    expect(await submitWorkerInfo(token, input)).toMatchObject(code("RATE_LIMITED"));
    expect(mocks.saveWorkerInfo).not.toHaveBeenCalled();
  });

  it("서버에서 다시 검증하고 오류에 입력 원문을 넣지 않는다", async () => {
    const result = await submitWorkerInfo(token, { ...input, rrn: "900101-1234567" });
    expect(result).toMatchObject(code("VALIDATION"));
    if (!result.ok) expect(Object.keys(result.error.fieldErrors ?? {})).toEqual(["rrn"]);
    expect(JSON.stringify(result)).not.toContain("1234567");
    expect(mocks.saveWorkerInfo).not.toHaveBeenCalled();
  });

  it("저장 실패는 그대로 돌려주고 세션은 바꾸지 않는다", async () => {
    mocks.saveWorkerInfo.mockResolvedValue({ ok: false, error: { code: "CONFLICT", message: "m" } });
    expect(await submitWorkerInfo(token, input)).toMatchObject(code("CONFLICT"));
    expect(mocks.advanceSubmitSession).not.toHaveBeenCalled();
  });

  it("세션 쿠키가 사라졌으면 처음부터 다시 하게 한다", async () => {
    mocks.advanceSubmitSession.mockResolvedValue(false);
    expect(await submitWorkerInfo(token, input)).toMatchObject(code("INVALID_STATE"));
  });

  it("예외는 INTERNAL 이고 토큰과 입력값을 기록하지 않는다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.saveWorkerInfo.mockRejectedValue(new Error("실패"));
    expect(await submitWorkerInfo(token, input)).toMatchObject(code("INTERNAL"));
    const logged = JSON.stringify(log.mock.calls);
    for (const raw of [token, "900101", "012-345-678901"]) expect(logged).not.toContain(raw);
    log.mockRestore();
  });
});

describe("submitConsent", () => {
  const input = {
    templateId: "3f0c2b9e-6a1d-4c8e-9b7a-1d2e3f4a5b6c",
    itemResults: { ga: true },
    signature: "data:image/png;base64,AAAA",
  };

  beforeEach(() => {
    mocks.requireSubmitSession.mockResolvedValue({
      ok: true,
      eventId: "event-1",
      sid: "sid-1",
      shiftId: "shift-1",
    });
    mocks.checkConsentSubmitRate.mockResolvedValue(true);
    mocks.saveConsent.mockResolvedValue({ ok: true, data: undefined });
  });

  it("세션의 근무 건에 저장한다. 요청 본문의 근무 건 값은 쓰지 않는다", async () => {
    const result = await submitConsent(token, { ...input, shiftId: "other", eventId: "other" });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(mocks.requireSubmitSession).toHaveBeenCalledWith(token, "consent");
    expect(mocks.checkConsentSubmitRate).toHaveBeenCalledWith("ip", "event-1", "sid-1");
    expect(mocks.saveConsent).toHaveBeenCalledWith({
      eventId: "event-1",
      shiftId: "shift-1",
      input,
      ip: "ip",
      userAgent: null,
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("저장에 실패하면 화면을 갱신하지 않는다", async () => {
    mocks.saveConsent.mockResolvedValue({ ok: false, error: { code: "CONFLICT", message: "m" } });
    expect(await submitConsent(token, input)).toMatchObject(code("CONFLICT"));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it.each([
    [{ ok: false, reason: "expired" }],
    [{ ok: true, eventId: "event-1", sid: "sid-1" }],
  ])("세션이나 근무 건이 없으면 저장하지 않는다 %j", async (access) => {
    mocks.requireSubmitSession.mockResolvedValue(access);
    expect(await submitConsent(token, input)).toMatchObject(code("INVALID_STATE"));
    expect(mocks.saveConsent).not.toHaveBeenCalled();
  });

  it("단계 redirect 는 그대로 통과시킨다", async () => {
    mocks.requireSubmitSession.mockRejectedValue(new Error("REDIRECT /info"));
    await expect(submitConsent(token, input)).rejects.toThrow("REDIRECT /info");
  });

  it("횟수를 넘으면 저장하지 않는다", async () => {
    mocks.checkConsentSubmitRate.mockResolvedValue(false);
    expect(await submitConsent(token, input)).toMatchObject(code("RATE_LIMITED"));
    expect(mocks.saveConsent).not.toHaveBeenCalled();
  });

  it.each([
    ["templateId", "x"],
    ["itemResults", { ga: "yes" }],
    ["signature", "data:image/jpeg;base64,AAAA"],
    ["signature", `data:image/png;base64,${"A".repeat(280_000)}`],
  ])("잘못된 %s 는 저장하지 않는다", async (field, value) => {
    const result = await submitConsent(token, { ...input, [field]: value });
    expect(result).toMatchObject(code("VALIDATION"));
    expect(mocks.saveConsent).not.toHaveBeenCalled();
  });

  it("예외는 INTERNAL 이고 토큰과 서명을 기록하지 않는다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.saveConsent.mockRejectedValue(new Error("실패"));
    expect(await submitConsent(token, input)).toMatchObject(code("INTERNAL"));
    const logged = JSON.stringify(log.mock.calls);
    for (const raw of [token, input.signature]) expect(logged).not.toContain(raw);
    log.mockRestore();
  });
});
