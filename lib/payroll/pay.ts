// 근로자 한 명의 주급 계산 (순수 함수). 금액은 원 단위 정수다.
//
// 가정
// - U-04: 기본급 대상 = 총 근로 - 연장. 야간(x0.5)은 연장(x1.5)·휴일(x0.5)과 중복 가산한다.
//         원 미만 절삭은 항목별로 주간 합산을 마친 뒤 한 번만 한다.
// - U-05: 주 15시간 이상이면 개근 여부와 관계없이 주휴수당 = 기본급 / 5.
// - U-06: 고용보험만 자동 계산하고 소득세 등은 예수금으로 수기 입력한다.
// - 시급은 근무일별로 적용한다. applied_wage 는 그 주 근무일 시급 중 최댓값(대표값)이라,
//   주중에 시급이 바뀐 주는 저장된 값만으로 금액을 다시 만들 수 없다.
// - 고용보험 요율은 주 종료일(일요일)에 적용되는 값 하나를 쓴다.

import { pickEffective } from "@/lib/codes/rates";

import { aggregateDailyMinutes, type WorkedShift } from "./hours";
import { weekRangeOf } from "./week";

const WEEKLY_HOLIDAY_MINUTES = 15 * 60;
// 요율 컬럼이 numeric(6,5)이므로 10만 배 하면 정수가 된다.
const RATE_SCALE = 100000;

export type PayAmounts = {
  basePay: number;
  weeklyHolidayPay: number;
  nightPay: number;
  overtimePay: number;
  holidayPay: number;
  deduction: number;
};

export type PayTotals = {
  grossPay: number;
  employmentInsurance: number;
  netPay: number;
};

export type PayrollInput = {
  /** 주 시작일(월요일) */
  weekStart: string;
  /** 근로자 한 명의 그 주 근무 건 */
  shifts: readonly WorkedShift[];
  wageRates: readonly { effective_from: string; hourly_wage: number }[];
  insuranceRates: readonly { effective_from: string; rate: number }[];
  /** 법정공휴일 YYYY-MM-DD */
  holidays: ReadonlySet<string>;
};

export type PayrollResult = PayAmounts &
  PayTotals & {
    /** 기본급 대상 시간. 총 근로시간 = dayHours + overtimeHours */
    dayHours: number;
    /** 야간과 휴일은 위 시간에 겹치는 가산 대상 시간 */
    nightHours: number;
    overtimeHours: number;
    holidayHours: number;
    appliedWage: number;
    appliedInsRate: number;
  };

/** U-05: 주휴수당 대상 판정 */
export function isWeeklyHolidayEligible(totalWorkedMinutes: number): boolean {
  return totalWorkedMinutes >= WEEKLY_HOLIDAY_MINUTES;
}

/**
 * 수당과 예수금에서 총급여, 고용보험(절삭), 차인지급액을 만든다. 수기 수정 재계산에도 쓴다.
 * 차인지급액이 음수가 되면 null.
 */
export function computeTotals(amounts: PayAmounts, insRate: number): PayTotals | null {
  const grossPay =
    amounts.basePay +
    amounts.weeklyHolidayPay +
    amounts.nightPay +
    amounts.overtimePay +
    amounts.holidayPay;
  // 3000 * 0.009 = 26.999... 같은 부동소수 오차를 피해 정수로 곱한다.
  const employmentInsurance = Math.floor(
    (grossPay * Math.round(insRate * RATE_SCALE)) / RATE_SCALE,
  );
  const netPay = grossPay - employmentInsurance - amounts.deduction;
  return netPay < 0 ? null : { grossPay, employmentInsurance, netPay };
}

/** 분을 시간(소수 2자리)으로. payroll_items 의 numeric(5,2) 저장용이며 금액 계산에는 쓰지 않는다. */
const toHours = (minutes: number) => Math.round((minutes * 100) / 60) / 100;

export function calculatePayrollItem(input: PayrollInput): PayrollResult {
  const week = weekRangeOf(input.weekStart);
  if (week.start !== input.weekStart) throw new Error("주 시작일은 월요일이어야 합니다.");
  if (input.shifts.length === 0) throw new Error("계산할 근무 건이 없습니다.");
  if (input.shifts.some(({ workDate }) => workDate < week.start || workDate > week.end)) {
    throw new Error("근무주간을 벗어난 근무 건이 있습니다.");
  }

  // 분 단위 합계. 시급을 곱한 값은 "원 x 분"이라 마지막에 60으로 나눈다.
  const minutes = { worked: 0, night: 0, overtime: 0, holiday: 0 };
  const weighted = { base: 0, night: 0, overtime: 0, holiday: 0 };
  let appliedWage = 0;

  for (const day of aggregateDailyMinutes(input.shifts, input.holidays)) {
    const wage = pickEffective(input.wageRates, day.date)?.hourly_wage;
    if (wage === undefined) throw new Error(`${day.date}에 적용할 시급이 없습니다.`);
    appliedWage = Math.max(appliedWage, wage);

    minutes.worked += day.workedMinutes;
    minutes.night += day.nightMinutes;
    minutes.overtime += day.overtimeMinutes;
    minutes.holiday += day.holidayMinutes;
    weighted.base += (day.workedMinutes - day.overtimeMinutes) * wage;
    weighted.night += day.nightMinutes * wage;
    weighted.overtime += day.overtimeMinutes * wage;
    weighted.holiday += day.holidayMinutes * wage;
  }

  const appliedInsRate = pickEffective(input.insuranceRates, week.end)?.rate;
  if (appliedInsRate === undefined) {
    throw new Error(`${week.end}에 적용할 고용보험 요율이 없습니다.`);
  }

  const basePay = Math.floor(weighted.base / 60);
  const amounts: PayAmounts = {
    basePay,
    weeklyHolidayPay: isWeeklyHolidayEligible(minutes.worked) ? Math.floor(basePay / 5) : 0,
    nightPay: Math.floor(weighted.night / 120), // x0.5
    overtimePay: Math.floor((weighted.overtime * 3) / 120), // x1.5
    holidayPay: Math.floor(weighted.holiday / 120), // x0.5
    deduction: 0,
  };
  const totals = computeTotals(amounts, appliedInsRate);
  // 예수금 0이고 요율이 1 이하라 음수가 될 수 없다.
  if (!totals) throw new Error("차인지급액이 음수입니다.");

  return {
    ...amounts,
    ...totals,
    dayHours: toHours(minutes.worked - minutes.overtime),
    nightHours: toHours(minutes.night),
    overtimeHours: toHours(minutes.overtime),
    holidayHours: toHours(minutes.holiday),
    appliedWage,
    appliedInsRate,
  };
}
