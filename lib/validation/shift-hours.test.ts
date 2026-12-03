import { describe, expect, it } from "vitest";

import { MAX_SAVE_ROWS, saveShiftHoursSchema, shiftHoursSchema } from "./shift-hours";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = {
  shiftId: uuid(1),
  updatedAt: "2026-12-03T06:00:00.123456+00:00",
  actualStart: "18:00",
  actualEnd: "02:00",
  breakMinutes: 60,
};

describe("shiftHoursSchema", () => {
  it("자정을 넘는 근무를 받고 출력값은 다시 통과한다", () => {
    const parsed = shiftHoursSchema.parse(row);
    expect(shiftHoursSchema.parse(parsed)).toEqual(row);
  });

  it.each([
    ["30분 단위가 아님", { actualStart: "18:10" }],
    ["시작과 종료가 같음", { actualEnd: "18:00" }],
    ["휴게가 총 시간 이상", { actualEnd: "19:00", breakMinutes: 60 }],
    ["음수 휴게", { breakMinutes: -1 }],
    ["소수 휴게", { breakMinutes: 0.5 }],
    ["상한 초과", { actualStart: "00:00", actualEnd: "23:00", breakMinutes: 481 }],
    ["빈 휴게", { breakMinutes: null }],
    ["낡은 화면 값 없음", { updatedAt: "" }],
  ])("%s 은 거부", (_, patch) => {
    expect(shiftHoursSchema.safeParse({ ...row, ...patch }).success).toBe(false);
  });
});

describe("saveShiftHoursSchema", () => {
  const many = (count: number) => Array.from({ length: count }, (_, i) => ({ ...row, shiftId: uuid(i) }));

  it("1건부터 상한까지 받는다", () => {
    expect(saveShiftHoursSchema.safeParse({ rows: many(1) }).success).toBe(true);
    expect(saveShiftHoursSchema.safeParse({ rows: many(MAX_SAVE_ROWS) }).success).toBe(true);
  });

  it("빈 목록, 상한 초과, 중복은 거부", () => {
    expect(saveShiftHoursSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(saveShiftHoursSchema.safeParse({ rows: many(MAX_SAVE_ROWS + 1) }).success).toBe(false);
    expect(saveShiftHoursSchema.safeParse({ rows: [row, row] }).success).toBe(false);
  });
});
