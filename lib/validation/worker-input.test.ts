import { describe, expect, it } from "vitest";
import { z } from "zod";

import { workerInputSchema } from "./worker-input";

// 체크섬만 맞춘 합성 번호
const valid = {
  name: "  홍길동 ",
  phone: "010-1234-5678",
  rrn: "900101-1234568",
  plannedStart: "09:00",
  plannedEnd: "18:30",
  bankId: "3f0c2b9e-6a1d-4c8e-9b7a-1d2e3f4a5b6c",
  accountNumber: "012-345 678901",
};

const errorsOf = (patch: Record<string, unknown>) => {
  const result = workerInputSchema.safeParse({ ...valid, ...patch });
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
};

describe("workerInputSchema", () => {
  it("이름 공백을 다듬고 계좌번호는 숫자만 남긴다. 출력은 다시 통과한다", () => {
    const parsed = workerInputSchema.parse(valid);
    expect(parsed.name).toBe("홍길동");
    expect(parsed.accountNumber).toBe("012345678901");
    expect(workerInputSchema.parse(parsed)).toEqual(parsed);
  });

  it("근무일자와 예금주는 받지 않는다", () => {
    const parsed = workerInputSchema.parse({ ...valid, workDate: "2000-01-01", accountHolder: "남" });
    expect(parsed).not.toHaveProperty("workDate");
    expect(parsed).not.toHaveProperty("accountHolder");
  });

  it.each([
    ["name", "   "],
    ["name", "가".repeat(51)],
    ["phone", "01012345678"],
    ["phone", "02-123-4567"],
    ["rrn", "9001011234568"],
    ["rrn", "900101-1234567"],
    ["rrn", "901301-1234568"],
    ["plannedStart", "09:15"],
    ["plannedEnd", "24:00"],
    ["bankId", ""],
    ["accountNumber", "12345"],
    ["accountNumber", "------"],
    ["accountNumber", "1".repeat(21)],
    ["accountNumber", "12345a789"],
  ])("%s 의 잘못된 값 %j 을 거부한다", (field, value) => {
    expect(Object.keys(errorsOf({ [field]: value }))).toEqual([field]);
  });

  it("시작과 종료가 같으면 거부하고, 종료가 더 이르면 받는다(다음 날)", () => {
    expect(Object.keys(errorsOf({ plannedEnd: "09:00" }))).toEqual(["plannedEnd"]);
    expect(errorsOf({ plannedStart: "22:00", plannedEnd: "06:00" })).toEqual({});
  });

  it("오류 메시지에 입력 원문을 넣지 않는다", () => {
    const text = JSON.stringify(
      errorsOf({ rrn: "900101-1234567", accountNumber: "99887766a", phone: "01099998888" }),
    );
    for (const raw of ["900101", "1234567", "99887766", "01099998888"]) {
      expect(text).not.toContain(raw);
    }
  });
});
