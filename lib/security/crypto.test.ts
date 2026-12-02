import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { decryptPiiUnsafe, encryptPii } from "./crypto";
import { hashRrn } from "./hash";

const b64 = () => randomBytes(32).toString("base64");

beforeEach(() => {
  process.env.PII_ENCRYPTION_KEY = b64();
  process.env.RRN_HMAC_KEY = b64();
});

describe("crypto", () => {
  it("라운드트립", () => {
    expect(decryptPiiUnsafe(encryptPii("9001011234567", "rrn"), "rrn")).toBe("9001011234567");
  });
  it("같은 평문도 매번 다른 암호문", () => {
    expect(encryptPii("x", "rrn")).not.toBe(encryptPii("x", "rrn"));
  });
  it("변조 탐지", () => {
    const [v, iv, tag, ct] = encryptPii("secret", "account").split(":");
    const flipped = Buffer.from(ct, "base64url");
    flipped[0] ^= 1;
    expect(() => decryptPiiUnsafe([v, iv, tag, flipped.toString("base64url")].join(":"), "account")).toThrow();
  });
  it("용도(AAD) 불일치 시 실패", () => {
    expect(() => decryptPiiUnsafe(encryptPii("secret", "rrn"), "account")).toThrow();
  });
  it("다른 키로 복호화 실패", () => {
    const enc = encryptPii("secret", "rrn");
    process.env.PII_ENCRYPTION_KEY = b64();
    expect(() => decryptPiiUnsafe(enc, "rrn")).toThrow("복호화에 실패했습니다.");
  });
  it("형식 오류", () => {
    expect(() => decryptPiiUnsafe("garbage", "rrn")).toThrow();
  });
  it("키 누락/길이 오류/동일 키 거부, 메시지에 키 미포함", () => {
    delete process.env.PII_ENCRYPTION_KEY;
    expect(() => encryptPii("x", "rrn")).toThrow();
    process.env.PII_ENCRYPTION_KEY = Buffer.from("short").toString("base64");
    expect(() => encryptPii("x", "rrn")).toThrow(/32바이트/);
    const same = b64();
    process.env.PII_ENCRYPTION_KEY = same;
    process.env.RRN_HMAC_KEY = same;
    try {
      encryptPii("x", "rrn");
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain(same);
    }
  });
});

describe("hashRrn", () => {
  it("하이픈 유무와 무관하게 동일, 다른 번호/다른 키는 다름", () => {
    const a = hashRrn("900101-1234567");
    expect(hashRrn("9001011234567")).toBe(a);
    expect(hashRrn("9001011234568")).not.toBe(a);
    process.env.RRN_HMAC_KEY = b64();
    expect(hashRrn("9001011234567")).not.toBe(a);
  });
  it("형식 오류는 원문 없이 throw", () => {
    expect(() => hashRrn("abc")).toThrow("주민등록번호 형식이 올바르지 않습니다.");
  });
});
