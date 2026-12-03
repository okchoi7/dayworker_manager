import { describe, expect, it } from "vitest";

import { weekRangeOf } from "./week";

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
