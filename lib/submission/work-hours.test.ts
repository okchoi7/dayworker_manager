import { describe, expect, it } from "vitest";

import { toPlannedRange } from "./planned-time";
import { calcContractHours } from "./work-hours";

const hours = (start: string, end: string) => {
  const range = toPlannedRange("2026-12-03", start, end);
  return calcContractHours(range.start, range.end);
};

describe("calcContractHours (U-03 가정: 총 8시간 이상 60분, 미만 30분 휴게)", () => {
  it.each([
    ["09:00", "17:00", 480, 60, 420],
    ["09:00", "16:30", 450, 30, 420],
    ["09:00", "17:30", 510, 60, 450],
    ["09:00", "13:00", 240, 30, 210],
    ["09:00", "09:30", 30, 30, 0],
  ])("%s~%s: 총 %i분, 휴게 %i분, 근로 %i분", (start, end, total, rest, work) => {
    expect(hours(start, end)).toEqual({
      totalMinutes: total,
      breakMinutes: rest,
      workMinutes: work,
    });
  });

  it("자정을 넘는 근무", () => {
    expect(hours("18:00", "02:30")).toEqual({
      totalMinutes: 510,
      breakMinutes: 60,
      workMinutes: 450,
    });
  });

  it("DB 가 돌려주는 UTC 표기도 같은 결과", () => {
    expect(calcContractHours("2026-12-03T00:00:00+00:00", "2026-12-03T08:00:00+00:00")).toEqual(
      hours("09:00", "17:00"),
    );
  });

  it.each([
    ["30분 단위가 아닌 시작", "2026-12-03T09:15:00+09:00", "2026-12-03T17:00:00+09:00"],
    ["30분 단위가 아닌 종료", "2026-12-03T09:00:00+09:00", "2026-12-03T17:00:01+09:00"],
    ["시작과 같은 종료", "2026-12-03T09:00:00+09:00", "2026-12-03T09:00:00+09:00"],
    ["시작보다 이른 종료", "2026-12-03T09:00:00+09:00", "2026-12-03T08:00:00+09:00"],
    ["시각이 아닌 값", "", "2026-12-03T08:00:00+09:00"],
  ])("%s 은 거부", (_, start, end) => {
    expect(() => calcContractHours(start, end)).toThrow();
  });
});
