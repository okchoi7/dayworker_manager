import { describe, expect, it } from "vitest";

import { toPlannedRange } from "@/lib/submission/planned-time";

import { aggregateDailyMinutes, type WorkedShift } from "./hours";

const DATE = "2026-11-09";

function shift(start: string, end: string, breakMinutes = 0, workDate = DATE): WorkedShift {
  const range = toPlannedRange(workDate, start, end);
  return { workDate, actualStart: range.start, actualEnd: range.end, breakMinutes };
}

function one(input: WorkedShift, holidays: string[] = []) {
  return aggregateDailyMinutes([input], new Set(holidays))[0];
}

describe("aggregateDailyMinutes: 연장 (U-04: 일 8시간 초과)", () => {
  it("정확히 8시간은 연장 0", () => {
    expect(one(shift("09:00", "18:00", 60))).toEqual({
      date: DATE,
      workedMinutes: 480,
      nightMinutes: 0,
      overtimeMinutes: 0,
      holidayMinutes: 0,
    });
  });

  it("8시간 30분은 연장 30분", () => {
    expect(one(shift("09:00", "18:30", 60)).overtimeMinutes).toBe(30);
  });

  it("휴게 0이면 총 시간이 근로시간", () => {
    expect(one(shift("09:00", "18:00"))).toMatchObject({
      workedMinutes: 540,
      overtimeMinutes: 60,
    });
  });

  it("같은 근무일의 두 건은 합산해 연장을 판정", () => {
    const result = aggregateDailyMinutes(
      [shift("09:00", "14:00"), shift("16:00", "21:00")],
      new Set(),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ workedMinutes: 600, overtimeMinutes: 120 });
  });

  it("다른 근무일은 따로 집계하고 날짜순으로 돌려준다", () => {
    const result = aggregateDailyMinutes(
      [shift("09:00", "14:00", 0, "2026-11-11"), shift("09:00", "14:00", 0, "2026-11-10")],
      new Set(),
    );
    expect(result.map((day) => [day.date, day.overtimeMinutes])).toEqual([
      ["2026-11-10", 0],
      ["2026-11-11", 0],
    ]);
  });
});

describe("aggregateDailyMinutes: 야간 (U-04: 22~06시)", () => {
  it.each([
    ["22시에 끝나면 0", "13:00", "22:00", 0, 0],
    ["22시부터 06시는 전부 야간", "22:00", "06:00", 0, 480],
    ["06시 이전 시작", "05:00", "14:00", 0, 60],
    ["휴게는 주간에서 먼저 뺀다", "18:00", "03:00", 60, 300],
    ["주간보다 긴 휴게는 나머지를 야간에서 뺀다", "21:00", "03:00", 90, 270],
    ["전부 야간이면 야간에서 뺀다", "23:00", "05:00", 60, 300],
    ["새벽 시작과 밤 종료는 양쪽을 합산", "05:00", "23:00", 0, 120],
    ["다음 날 밤까지 이어지는 근무", "23:00", "22:30", 0, 450],
  ])("%s", (_, start, end, breakMinutes, night) => {
    expect(one(shift(start, end, breakMinutes)).nightMinutes).toBe(night);
  });

  it("자정을 넘는 근무는 시작일에 속한다", () => {
    expect(one(shift("18:00", "03:00", 60))).toMatchObject({
      date: DATE,
      workedMinutes: 480,
      overtimeMinutes: 0,
    });
  });

  it("DB가 UTC로 돌려준 timestamptz도 한국 시간으로 계산", () => {
    const result = one({
      workDate: DATE,
      actualStart: "2026-11-09T13:00:00+00:00",
      actualEnd: "2026-11-09T15:00:00+00:00",
      breakMinutes: 0,
    });
    expect(result).toMatchObject({ workedMinutes: 120, nightMinutes: 120 });
  });
});

describe("aggregateDailyMinutes: 휴일 (근무 시작일 기준)", () => {
  it("공휴일에 시작하면 다음 날 시간까지 휴일", () => {
    expect(one(shift("18:00", "03:00", 60), [DATE]).holidayMinutes).toBe(480);
  });

  it("공휴일 전날 시작하면 자정 이후도 휴일이 아니다", () => {
    expect(one(shift("18:00", "03:00", 60), ["2026-11-10"]).holidayMinutes).toBe(0);
  });
});

describe("aggregateDailyMinutes: 잘못된 입력", () => {
  const base = shift("09:00", "18:00");

  it.each<[string, Partial<WorkedShift>]>([
    ["시각 형식 오류", { actualStart: "내일" }],
    ["근무일 형식 오류", { workDate: "2026/11/09" }],
    ["종료가 시작과 같음", { actualEnd: base.actualStart }],
    ["24시간 이상", { actualEnd: "2026-11-10T09:00:00+09:00" }],
    ["시작이 근무일이 아님", { workDate: "2026-11-08" }],
    ["초 단위 시각", { actualStart: "2026-11-09T09:00:30+09:00" }],
    ["음수 휴게", { breakMinutes: -30 }],
    ["소수 휴게", { breakMinutes: 0.5 }],
    ["총 시간 이상의 휴게", { breakMinutes: 540 }],
  ])("%s 은 거부", (_, patch) => {
    expect(() => aggregateDailyMinutes([{ ...base, ...patch }], new Set())).toThrow();
  });
});
