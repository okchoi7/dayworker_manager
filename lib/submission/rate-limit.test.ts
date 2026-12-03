import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const rpc = vi.fn();
  return { rpc, createServiceClient: vi.fn(() => ({ rpc })) };
});
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mocks.createServiceClient }));

import {
  checkConsentSubmitRate,
  checkContractSubmitRate,
  checkInfoSubmitRate,
  checkSubmitRate,
  getClientIp,
} from "./rate-limit";

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUBMIT_SESSION_SECRET = randomBytes(32).toString("base64");
  mocks.rpc.mockResolvedValue({ data: true, error: null });
});

describe("getClientIp", () => {
  it.each([
    [{ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }, "203.0.113.5"],
    [{ "x-forwarded-for": " 203.0.113.5 ", "x-real-ip": "10.0.0.2" }, "203.0.113.5"],
    [{ "x-forwarded-for": "", "x-real-ip": "10.0.0.2" }, "10.0.0.2"],
    [{}, "unknown"],
  ] as [Record<string, string>, string][])("%j -> %s", (headers, ip) => {
    expect(getClientIp(new Headers(headers))).toBe(ip);
  });
});

describe("checkSubmitRate", () => {
  const keyOf = (call: number) => mocks.rpc.mock.calls[call][1].p_key as string;

  it("IP 원문 대신 행사+IP 해시를 보낸다", async () => {
    await checkSubmitRate("203.0.113.5", "event-1");
    await checkSubmitRate("203.0.113.5", "event-1");
    await checkSubmitRate("203.0.113.5", "event-2");
    await checkSubmitRate("203.0.113.6", "event-1");

    expect(mocks.rpc).toHaveBeenCalledWith("hit_submit_rate_limit", {
      p_key: expect.stringMatching(/^[0-9a-f]{64}$/),
      p_limit: 100,
      p_window_seconds: 600,
    });
    expect(keyOf(1)).toBe(keyOf(0));
    expect(new Set([keyOf(0), keyOf(2), keyOf(3)]).size).toBe(3);
    expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain("203.0.113");
  });

  it("한도를 넘으면 false", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    expect(await checkSubmitRate("ip", "event-1")).toBe(false);
  });

  it("확인 실패는 통과시키지 않고 throw", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "db detail" } });
    await expect(checkSubmitRate("ip", "event-1")).rejects.toThrow("제출 횟수를 확인하지 못했습니다.");
  });
});

describe("checkInfoSubmitRate", () => {
  it("세션(10회)과 행사+IP(100회)를 새 세션 발급과 다른 키로 센다", async () => {
    await checkSubmitRate("203.0.113.5", "event-1");
    expect(await checkInfoSubmitRate("203.0.113.5", "event-1", "sid-1")).toBe(true);

    const args = mocks.rpc.mock.calls.map((call) => call[1]);
    expect(args.map((a) => a.p_limit)).toEqual([100, 10, 100]);
    expect(new Set(args.map((a) => a.p_key)).size).toBe(3);
    expect(JSON.stringify(args)).not.toContain("203.0.113");
  });

  it("세션 한도를 넘으면 IP 횟수는 세지 않는다", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    expect(await checkInfoSubmitRate("ip", "event-1", "sid-1")).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});

describe("checkConsentSubmitRate", () => {
  it("인적사항 제출과 다른 키로 세션 10회, 행사+IP 100회를 센다", async () => {
    await checkInfoSubmitRate("ip", "event-1", "sid-1");
    expect(await checkConsentSubmitRate("ip", "event-1", "sid-1")).toBe(true);

    const args = mocks.rpc.mock.calls.map((call) => call[1]);
    expect(args.map((a) => a.p_limit)).toEqual([10, 100, 10, 100]);
    expect(new Set(args.map((a) => a.p_key)).size).toBe(4);
  });
});

describe("checkContractSubmitRate", () => {
  it("동의 제출과 다른 키로 세션 10회, 행사+IP 100회를 센다", async () => {
    await checkConsentSubmitRate("ip", "event-1", "sid-1");
    expect(await checkContractSubmitRate("ip", "event-1", "sid-1")).toBe(true);

    const args = mocks.rpc.mock.calls.map((call) => call[1]);
    expect(args.map((a) => a.p_limit)).toEqual([10, 100, 10, 100]);
    expect(new Set(args.map((a) => a.p_key)).size).toBe(4);
  });
});
