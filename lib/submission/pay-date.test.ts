import { describe, expect, it } from "vitest";

import { payDateFor } from "./pay-date";

describe("payDateFor (U-02 가정: 월~일 근무주의 다음 월요일 지급)", () => {
  it.each([
    ["월요일", "2026-11-30", "2026-12-07"],
    ["화요일", "2026-12-01", "2026-12-07"],
    ["토요일", "2026-12-05", "2026-12-07"],
    ["일요일", "2026-12-06", "2026-12-07"],
    ["연말", "2026-12-31", "2027-01-04"],
  ])("%s 근무(%s)는 %s 지급", (_, workDate, payDate) => {
    expect(payDateFor(workDate)).toBe(payDate);
  });
});
