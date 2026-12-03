// 마감 가능 여부 판정 (순수 함수). DB(close_payroll_week)는 근무 건 상태와 항목 유무만 확인하므로,
// 시급, 요율, 공휴일로 다시 계산한 값과의 차이는 여기서 거른다.

import type { PayrollPreview, PayrollShift } from "./preview";

/**
 * 다시 계산해야 마감할 수 있는 근로자 id.
 * - 급여에 반영하지 않은 근무 건(hours_entered)이 있다.
 * - 항목이 없거나(not_calculated) 저장값이 계산값과 다르다(stale).
 * 수기 수정 건의 근무 정보 변경은 '유지'로 재계산해도 남으므로 막지 않고 화면에서 경고한다.
 */
export function recalcWorkerIds(
  rows: readonly Pick<PayrollPreview, "workerId" | "state">[],
  shifts: readonly Pick<PayrollShift, "workerId" | "status">[],
): string[] {
  const ids = new Set(
    shifts.filter((shift) => shift.status === "hours_entered").map((shift) => shift.workerId),
  );
  for (const row of rows) {
    if (row.state === "not_calculated" || row.state === "stale") ids.add(row.workerId);
  }
  return [...ids];
}
