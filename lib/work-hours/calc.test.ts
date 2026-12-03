import { describe, expect, it } from "vitest";

import { calcTotalMinutes, calcWorkMinutes, defaultBreakMinutes } from "./calc";

describe("calcTotalMinutes", () => {
  it("같은 날과 자정 넘김", () => {
    expect(calcTotalMinutes("18:00", "22:30")).toBe(270);
    expect(calcTotalMinutes("18:00", "02:00")).toBe(480);
    expect(calcTotalMinutes("23:30", "00:00")).toBe(30);
  });

  it.each([
    ["18:00", "18:00"],
    ["", "18:00"],
    ["18:00", "18:15"],
    ["24:00", "01:00"],
  ])("%j ~ %j 는 null", (start, end) => {
    expect(calcTotalMinutes(start, end)).toBeNull();
  });
});

describe("calcWorkMinutes", () => {
  it("휴게를 뺀다", () => {
    expect(calcWorkMinutes("18:00", "02:00", 60)).toBe(420);
    expect(calcWorkMinutes("18:00", "19:00", 0)).toBe(60);
    expect(calcWorkMinutes("18:00", "19:00", 59)).toBe(1);
  });

  it.each([60, 61, -1, 1.5, Number.NaN])("1시간 근무에서 휴게 %s 분은 null", (minutes) => {
    expect(calcWorkMinutes("18:00", "19:00", minutes)).toBeNull();
  });
});

describe("defaultBreakMinutes (U-03)", () => {
  it.each([
    [30, 0],
    [60, 30],
    [450, 30],
    [480, 60],
  ])("총 %i분이면 %i분", (total, expected) => {
    expect(defaultBreakMinutes(total)).toBe(expected);
  });
});
