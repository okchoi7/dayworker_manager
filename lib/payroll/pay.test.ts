import { describe, expect, it } from "vitest";

import { toPlannedRange } from "@/lib/submission/planned-time";

import type { WorkedShift } from "./hours";
import {
  calculatePayrollItem,
  computeTotals,
  isWeeklyHolidayEligible,
  type PayrollInput,
} from "./pay";

// PRD 8장에는 숫자 예시가 없어, 시급 10,900원과 요율 0.9%로 산식을 손계산한 값을 고정한다.
const WEEK = "2026-11-09";
const WEEKDAYS = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"];

function shift(workDate: string, start: string, end: string, breakMinutes = 0): WorkedShift {
  const range = toPlannedRange(workDate, start, end);
  return { workDate, actualStart: range.start, actualEnd: range.end, breakMinutes };
}

function calculate(shifts: WorkedShift[], patch: Partial<PayrollInput> = {}) {
  return calculatePayrollItem({
    weekStart: WEEK,
    shifts,
    wageRates: [{ effective_from: "2026-01-01", hourly_wage: 10900 }],
    insuranceRates: [{ effective_from: "2026-01-01", rate: 0.009 }],
    holidays: new Set(),
    ...patch,
  });
}

const threeHours = (date: string) => shift(date, "09:00", "12:00");

describe("PRD 8장 산식", () => {
  it("U-05: 정확히 15시간이면 주휴수당 = 기본급 / 5", () => {
    expect(calculate(WEEKDAYS.map(threeHours))).toEqual({
      dayHours: 15,
      nightHours: 0,
      overtimeHours: 0,
      holidayHours: 0,
      basePay: 163500,
      weeklyHolidayPay: 32700,
      nightPay: 0,
      overtimePay: 0,
      holidayPay: 0,
      grossPay: 196200,
      employmentInsurance: 1765,
      deduction: 0,
      netPay: 194435,
      appliedWage: 10900,
      appliedInsRate: 0.009,
    });
  });

  it("U-05: 14시간 30분이면 주휴수당 없음", () => {
    const shifts = [...WEEKDAYS.slice(0, 4).map(threeHours), shift(WEEKDAYS[4], "09:00", "11:30")];
    expect(calculate(shifts)).toMatchObject({
      dayHours: 14.5,
      basePay: 158050,
      weeklyHolidayPay: 0,
      grossPay: 158050,
      employmentInsurance: 1422,
      netPay: 156628,
    });
  });

  it("U-05: 판정 경계는 900분", () => {
    expect(isWeeklyHolidayEligible(899)).toBe(false);
    expect(isWeeklyHolidayEligible(900)).toBe(true);
  });

  it("U-05: 15시간 판정에는 연장시간도 포함", () => {
    // 10시간 + 5시간: 기본 대상은 13시간이지만 총 근로는 15시간
    const result = calculate([
      shift(WEEKDAYS[0], "09:00", "19:00"),
      shift(WEEKDAYS[1], "09:00", "14:00"),
    ]);
    expect(result).toMatchObject({ dayHours: 13, overtimeHours: 2, weeklyHolidayPay: 28340 });
  });

  it("U-04: 야간과 연장은 중복 가산하고 연장은 기본급에서 제외", () => {
    expect(calculate([shift(WEEKDAYS[0], "14:00", "01:00", 60)])).toMatchObject({
      dayHours: 8,
      nightHours: 3,
      overtimeHours: 2,
      basePay: 87200,
      nightPay: 16350,
      overtimePay: 32700,
      grossPay: 136250,
      employmentInsurance: 1226,
      netPay: 135024,
    });
  });

  it("공휴일 근무는 0.5배를 가산", () => {
    const result = calculate([shift(WEEKDAYS[0], "09:00", "18:00", 60)], {
      holidays: new Set([WEEKDAYS[0]]),
    });
    expect(result).toMatchObject({
      holidayHours: 8,
      basePay: 87200,
      holidayPay: 43600,
      grossPay: 130800,
    });
  });

  it("U-04: 원 미만은 일별이 아니라 주 합계에서 한 번 절삭", () => {
    // 30분 x 10001원 = 5000.5원. 이틀이면 10001원(일별 절삭이면 10000원)
    const result = calculate(
      [shift(WEEKDAYS[0], "22:00", "22:30"), shift(WEEKDAYS[1], "22:00", "22:30")],
      { wageRates: [{ effective_from: "2026-01-01", hourly_wage: 10001 }] },
    );
    expect(result).toMatchObject({ basePay: 10001, nightPay: 5000 });
  });

  it("30분 단위가 아닌 휴게는 시간만 반올림하고 금액은 분으로 계산", () => {
    // 3시간 - 10분 = 170분
    const result = calculate([shift(WEEKDAYS[0], "09:00", "12:00", 10)]);
    expect(result).toMatchObject({ dayHours: 2.83, basePay: 30883 });
  });
});

describe("적용 시급과 요율", () => {
  const newYear = {
    weekStart: "2026-12-28",
    wageRates: [
      { effective_from: "2027-01-01", hourly_wage: 11000 },
      { effective_from: "2026-01-01", hourly_wage: 10900 },
    ],
  };

  it("주중에 시급이 바뀌면 근무일별로 적용하고 appliedWage 는 최댓값", () => {
    const result = calculate([threeHours("2026-12-31"), threeHours("2027-01-01")], newYear);
    expect(result).toMatchObject({ basePay: 65700, appliedWage: 11000 });
  });

  it("appliedWage 는 근무한 날의 시급만 반영", () => {
    expect(calculate([threeHours("2026-12-31")], newYear).appliedWage).toBe(10900);
  });

  it("요율은 주 종료일에 적용되는 값", () => {
    const result = calculate([threeHours(WEEKDAYS[0])], {
      insuranceRates: [
        { effective_from: "2026-01-01", rate: 0.009 },
        { effective_from: "2026-11-15", rate: 0.01 },
        { effective_from: "2026-11-16", rate: 0.02 },
      ],
    });
    expect(result).toMatchObject({ appliedInsRate: 0.01, employmentInsurance: 327 });
  });

  it("시급이나 요율이 없으면 기본값으로 대체하지 않고 거부", () => {
    const shifts = [threeHours(WEEKDAYS[0])];
    expect(() => calculate(shifts, { wageRates: [] })).toThrow("시급");
    expect(() => calculate(shifts, { insuranceRates: [] })).toThrow("요율");
  });
});

describe("computeTotals (U-06: 고용보험만 자동, 나머지는 예수금)", () => {
  const amounts = {
    basePay: 163500,
    weeklyHolidayPay: 32700,
    nightPay: 0,
    overtimePay: 0,
    holidayPay: 0,
    deduction: 10000,
  };

  it("차인지급액 = 총급여 - 고용보험 - 예수금", () => {
    expect(computeTotals(amounts, 0.009)).toEqual({
      grossPay: 196200,
      employmentInsurance: 1765,
      netPay: 184435,
    });
  });

  it("고용보험 절삭에 부동소수 오차가 없다", () => {
    const result = computeTotals(
      { ...amounts, basePay: 3000, weeklyHolidayPay: 0, deduction: 0 },
      0.009,
    );
    expect(result?.employmentInsurance).toBe(27);
  });

  it("차인지급액 0은 허용하고 음수는 null", () => {
    expect(computeTotals({ ...amounts, deduction: 194435 }, 0.009)?.netPay).toBe(0);
    expect(computeTotals({ ...amounts, deduction: 194436 }, 0.009)).toBeNull();
  });
});

describe("잘못된 입력", () => {
  const shifts = [threeHours(WEEKDAYS[0])];

  it("월요일이 아닌 주 시작일은 거부", () => {
    expect(() => calculate(shifts, { weekStart: "2026-11-10" })).toThrow("월요일");
  });

  it("빈 근무 목록은 거부", () => {
    expect(() => calculate([])).toThrow("근무 건");
  });

  it.each(["2026-11-08", "2026-11-16"])("주 밖의 근무일 %s 는 거부", (date) => {
    expect(() => calculate([threeHours(date)])).toThrow("근무주간");
  });
});
