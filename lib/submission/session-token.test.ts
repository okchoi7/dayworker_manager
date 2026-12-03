import { createHmac, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { signSubmitSession, verifySubmitSession, type SubmitSession } from "./session-token";

const b64 = () => randomBytes(32).toString("base64");
const now = new Date("2027-01-10T12:00:00+09:00");
const session: SubmitSession = { v: 1, eid: "event-1", sid: "sid-1", exp: now.getTime() / 1000 + 60 };

beforeEach(() => {
  process.env.SUBMIT_SESSION_SECRET = b64();
  delete process.env.PII_ENCRYPTION_KEY;
  delete process.env.RRN_HMAC_KEY;
});

/** 올바른 서명을 붙인 임의 본문 */
function signRaw(text: string): string {
  const body = Buffer.from(text).toString("base64url");
  const key = Buffer.from(process.env.SUBMIT_SESSION_SECRET!, "base64");
  return `${body}.${createHmac("sha256", key).update(`session:${body}`).digest("base64url")}`;
}

describe("submit session token", () => {
  it("라운드트립 (shiftId 유무)", () => {
    expect(verifySubmitSession(signSubmitSession(session), now)).toEqual(session);
    const withShift = { ...session, shiftId: "shift-1" };
    expect(verifySubmitSession(signSubmitSession(withShift), now)).toEqual(withShift);
  });

  it("만료 시각부터 거부", () => {
    const raw = signSubmitSession(session);
    expect(verifySubmitSession(raw, new Date(session.exp * 1000 - 1))).not.toBeNull();
    expect(verifySubmitSession(raw, new Date(session.exp * 1000))).toBeNull();
  });

  it("본문이나 서명을 바꾸면 거부", () => {
    const [body, signature] = signSubmitSession(session).split(".");
    const forged = Buffer.from(JSON.stringify({ ...session, shiftId: "other" })).toString("base64url");
    expect(verifySubmitSession(`${forged}.${signature}`, now)).toBeNull();
    expect(verifySubmitSession(`${body}.${signature.slice(1)}`, now)).toBeNull();
  });

  it("다른 키로 서명한 값은 거부", () => {
    const raw = signSubmitSession(session);
    process.env.SUBMIT_SESSION_SECRET = b64();
    expect(verifySubmitSession(raw, now)).toBeNull();
  });

  it.each([undefined, "", "abc", "a.b.c", ".sig", "a".repeat(2000)])("형식 오류 %j", (raw) => {
    expect(verifySubmitSession(raw, now)).toBeNull();
  });

  it.each([
    "not json",
    "null",
    JSON.stringify({ ...session, v: 2 }),
    JSON.stringify({ ...session, eid: "" }),
    JSON.stringify({ ...session, shiftId: 1 }),
    JSON.stringify({ ...session, exp: "9999999999" }),
  ])("서명이 맞아도 내용이 어긋나면 거부: %s", (text) => {
    expect(verifySubmitSession(signRaw(text), now)).toBeNull();
  });

  it("키 누락, 길이 오류, 개인정보 키 재사용은 throw", () => {
    delete process.env.SUBMIT_SESSION_SECRET;
    expect(() => signSubmitSession(session)).toThrow("SUBMIT_SESSION_SECRET");
    process.env.SUBMIT_SESSION_SECRET = Buffer.from("short").toString("base64");
    expect(() => signSubmitSession(session)).toThrow(/32바이트/);
    for (const name of ["PII_ENCRYPTION_KEY", "RRN_HMAC_KEY"] as const) {
      const same = b64();
      process.env.SUBMIT_SESSION_SECRET = same;
      process.env[name] = same;
      expect(() => signSubmitSession(session)).toThrow(name);
      delete process.env[name];
    }
  });
});
