// 근무 건과 저장된 급여 항목으로 근로자별 계산 결과와 상태를 만든다 (순수 함수).
//
// 상태
// - not_calculated: 저장된 항목이 없다.
// - manual: 급여 항목을 수기 수정했다. 재계산 때 유지/덮어쓰기를 고른다.
// - stale: 저장값이 지금 계산한 값과 다르거나, 계산 뒤에 근무시간이 다시 저장됐다.
// - current: 저장값이 지금 계산한 값과 같다.

import type { PayrollItemRow } from "@/lib/types/database";

import type { WorkedShift } from "./hours";
import { calculatePayrollItem, type PayrollInput, type PayrollResult } from "./pay";

export type PayrollShift = WorkedShift & {
  id: string;
  workerId: string;
  updatedAt: string;
  status: "hours_entered" | "calculated";
};

export type StoredPayrollItem = Omit<
  PayrollItemRow,
  "created_at" | "payroll_week_id"
>;

export type PayrollRates = Pick<PayrollInput, "wageRates" | "insuranceRates" | "holidays">;

export type PayrollRowState = "not_calculated" | "current" | "stale" | "manual";

export type PayrollPreview = {
  workerId: string;
  /** 계산할 수 없으면 null 이고 error 에 이유가 있다. */
  computed: PayrollResult | null;
  error: string | null;
  stored: StoredPayrollItem | null;
  state: PayrollRowState;
  /** 저장 뒤에 계산 근거(시간, 시급, 요율)가 달라졌다. 수기 수정 건에도 표시한다. */
  sourceChanged: boolean;
  /** 같은 근로자의 근무 시간이 겹친다. 계산은 합산한다. */
  overlap: boolean;
};

export function groupByWorker<T extends { workerId: string }>(shifts: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const shift of shifts) {
    const group = groups.get(shift.workerId);
    if (group) group.push(shift);
    else groups.set(shift.workerId, [shift]);
  }
  return groups;
}

export function hasOverlap(shifts: readonly WorkedShift[]): boolean {
  const ranges = shifts
    .map(({ actualStart, actualEnd }) => [Date.parse(actualStart), Date.parse(actualEnd)])
    .sort(([a], [b]) => a - b);
  let latestEnd = -Infinity;
  for (const [start, end] of ranges) {
    if (start < latestEnd) return true;
    latestEnd = Math.max(latestEnd, end);
  }
  return false;
}

/** 시간, 시급, 요율이 저장값과 같은지. 수기 수정이 바꾸지 않는 값만 본다. */
const sameSource = (item: StoredPayrollItem, result: PayrollResult) =>
  item.day_hours === result.dayHours &&
  item.night_hours === result.nightHours &&
  item.overtime_hours === result.overtimeHours &&
  item.holiday_hours === result.holidayHours &&
  item.applied_wage === result.appliedWage &&
  item.applied_ins_rate === result.appliedInsRate;

// 예수금과 차인지급액은 수기 값에 따라 달라지므로 비교하지 않는다.
const sameAmounts = (item: StoredPayrollItem, result: PayrollResult) =>
  item.base_pay === result.basePay &&
  item.weekly_holiday_pay === result.weeklyHolidayPay &&
  item.night_pay === result.nightPay &&
  item.overtime_pay === result.overtimePay &&
  item.holiday_pay === result.holidayPay &&
  item.gross_pay === result.grossPay &&
  item.employment_insurance === result.employmentInsurance;

/** 계산 대상 근무 건이 있는 근로자마다 한 줄 */
export function buildPayrollPreviews(
  weekStart: string,
  shifts: readonly PayrollShift[],
  items: readonly StoredPayrollItem[],
  rates: PayrollRates,
): PayrollPreview[] {
  const stored = new Map(items.map((item) => [item.worker_id, item]));

  return [...groupByWorker(shifts)].map(([workerId, own]) => {
    let computed: PayrollResult | null = null;
    let error: string | null = null;
    try {
      computed = calculatePayrollItem({ weekStart, shifts: own, ...rates });
    } catch (cause) {
      // 엔진의 오류 문구에는 날짜만 있고 개인정보가 없다.
      error = cause instanceof Error ? cause.message : "급여를 계산할 수 없습니다.";
    }

    const item = stored.get(workerId) ?? null;
    const sourceChanged =
      item !== null &&
      (own.some((shift) => shift.status === "hours_entered") ||
        computed === null ||
        !sameSource(item, computed));
    const state: PayrollRowState = !item
      ? "not_calculated"
      : item.is_manually_edited
        ? "manual"
        : sourceChanged || !sameAmounts(item, computed!)
          ? "stale"
          : "current";

    return {
      workerId,
      computed,
      error,
      stored: item,
      state,
      sourceChanged,
      overlap: hasOverlap(own),
    };
  });
}
