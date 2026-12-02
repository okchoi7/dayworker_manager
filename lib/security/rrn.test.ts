import { describe, expect, it } from "vitest";
import { isValidRrn, isValidRrnChecksum, normalizeRrn } from "./rrn";
import { maskAccount, maskPhone, maskRrn } from "./mask";

// 체크섬을 만족하도록 생성한 테스트용 번호(실존 번호 아님)
function make(front6: string, gender: string, mid5: string) {
  const d = front6 + gender + mid5;
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  const sum = w.reduce((a, x, i) => a + x * Number(d[i]), 0);
  return d + String((11 - (sum % 11)) % 10);
}

describe("rrn", () => {
  const valid = make("900101", "1", "23456");
  it("정규화", () => {
    expect(normalizeRrn("900101-1234567")).toBe("9001011234567");
    expect(normalizeRrn("12345")).toBeNull();
    expect(normalizeRrn("90010a1234567")).toBeNull();
  });
  it("유효한 번호 통과", () => {
    expect(isValidRrnChecksum(valid)).toBe(true);
    expect(isValidRrn(`${valid.slice(0, 6)}-${valid.slice(6)}`)).toBe(true);
  });
  it("체크섬 오류 거부, strict=false면 허용", () => {
    const bad = valid.slice(0, 12) + String((Number(valid[12]) + 1) % 10);
    expect(isValidRrn(bad)).toBe(false);
    expect(isValidRrn(bad, false)).toBe(true);
  });
  it("존재하지 않는 날짜/성별코드 거부", () => {
    expect(isValidRrn(make("901301", "1", "23456"))).toBe(false);
    expect(isValidRrn(make("900230", "1", "23456"))).toBe(false);
    expect(isValidRrn(make("900101", "9", "23456"))).toBe(false);
  });
});

describe("mask", () => {
  it("주민번호", () => {
    expect(maskRrn("900101-1234567")).toBe("900101-*******");
    expect(maskRrn("")).toBe("******-*******");
  });
  it("계좌", () => {
    expect(maskAccount("110-123-456789")).toBe("***-***-**6789");
    expect(maskAccount("12")).toBe("****");
  });
  it("연락처", () => {
    expect(maskPhone("010-1234-5678")).toBe("010-****-5678");
    expect(maskPhone("1")).toBe("***-****-****");
  });
});
