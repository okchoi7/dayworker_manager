import { describe, expect, it } from "vitest";

import { toPlannedRange } from "./planned-time";

describe("toPlannedRange", () => {
  it("같은 날 안의 근무", () => {
    expect(toPlannedRange("2026-12-03", "09:00", "18:30")).toEqual({
      start: "2026-12-03T09:00:00+09:00",
      end: "2026-12-03T18:30:00+09:00",
    });
  });

  it.each([
    ["2026-12-03", "2026-12-04"],
    ["2026-12-31", "2027-01-01"],
    ["2028-02-28", "2028-02-29"],
  ])("%s 의 자정 넘김 근무는 %s 에 끝난다", (date, endDate) => {
    expect(toPlannedRange(date, "22:00", "00:00").end).toBe(`${endDate}T00:00:00+09:00`);
  });
});
