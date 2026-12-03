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
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/events/public", () => ({
  findEventByToken: mocks.findEventByToken,
  judgeEntry: mocks.judgeEntry,
}));
vi.mock("@/lib/submission/session", () => ({
  readSubmitState: mocks.readSubmitState,
  issueSubmitSession: mocks.issueSubmitSession,
}));
vi.mock("@/lib/submission/rate-limit", () => ({
  checkSubmitRate: mocks.checkSubmitRate,
  getClientIp: () => "ip",
}));
vi.mock("@/lib/submission/purge", () => ({ purgeExpiredPending: mocks.purgeExpiredPending }));

import { startSubmission } from "./actions";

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
