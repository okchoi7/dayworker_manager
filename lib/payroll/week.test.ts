import { describe, expect, it } from "vitest";

import { weekLabel, weekLabelParts, weekRangeOf } from "./week";

describe("weekRangeOf (U-02: 월~일)", () => {
  it.each([
    ["월요일은 그 날이 시작", "2026-11-09", "2026-11-09", "2026-11-15"],
    ["일요일은 그 날이 끝", "2026-11-15", "2026-11-09", "2026-11-15"],
    ["월 경계", "2026-12-01", "2026-11-30", "2026-12-06"],
    ["연말 경계", "2027-01-01", "2026-12-28", "2027-01-03"],
    ["윤년 2월", "2028-02-29", "2028-02-28", "2028-03-05"],
  ])("%s", (_, date, start, end) => {
    expect(weekRangeOf(date)).toEqual({ start, end });
  });

  it.each(["", "2026-02-30", "2026-13-01", "내일"])("잘못된 날짜 %j 는 거부", (date) => {
    expect(() => weekRangeOf(date)).toThrow();
  });
});

describe("weekLabel (U-02: 월요일이 속한 달)", () => {
  it.each([
    ["PRD 예시의 월요일", "2026-11-09", "11월 2주차"],
    ["PRD 예시의 일요일", "2026-11-15", "11월 2주차"],
    ["1일이 일요일이면 지난달 주", "2026-11-01", "10월 4주차"],
    ["월 경계는 월요일의 달", "2026-12-01", "11월 5주차"],
    ["1일이 월요일이면 1주차", "2027-02-01", "2월 1주차"],
  ])("%s", (_, date, label) => {
    expect(weekLabel(date)).toBe(label);
  });

  it("연말에 걸친 주의 연도는 월요일 기준", () => {
    expect(weekLabelParts("2027-01-01")).toEqual({ year: 2026, month: 12, week: 4 });
  });

  it("잘못된 날짜는 거부", () => {
    expect(() => weekLabel("2026-02-30")).toThrow();
  });
});
