"use server";

import { refresh } from "next/cache";

import type { ActionResult } from "@/lib/actions/result";
import { invalidInput, requireActor } from "@/lib/auth/admin-action";
import * as payroll from "@/lib/payroll/service";
import { createClient } from "@/lib/supabase/server";
import {
  calculatePayrollSchema,
  closePayrollWeekSchema,
  payrollItemEditSchema,
  reopenPayrollWeekSchema,
} from "@/lib/validation/payroll-edit";

// 충돌, 잠금, 상태 오류는 화면이 낡았다는 뜻이므로 성공과 함께 갱신한다.
function refreshIfOutdated<T>(result: ActionResult<T>) {
  if (result.ok || ["CONFLICT", "LOCKED", "INVALID_STATE", "NOT_FOUND"].includes(result.error.code)) {
    refresh();
  }
  return result;
}

/** hr/admin 확인 -> 입력 검증 -> 로그인 사용자 클라이언트(RLS)로 계산, 저장 */
export async function calculatePayroll(input: unknown) {
  const actor = await requireActor("admin", "hr");
  if (!actor.ok) return actor;
  const parsed = calculatePayrollSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  return refreshIfOutdated(await payroll.calculatePayrollWeek(await createClient(), parsed.data));
}

/** 예수금과 급여 항목 수기 저장. 수정 이력은 DB 트리거가 남긴다. */
export async function updatePayrollItem(input: unknown) {
  const actor = await requireActor("admin", "hr");
  if (!actor.ok) return actor;
  const parsed = payrollItemEditSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  return refreshIfOutdated(await payroll.updatePayrollItem(await createClient(), parsed.data));
}

/** hr/admin의 마감 확정. 마감 이력은 DB 트리거가 남긴다. */
export async function closePayrollWeek(input: unknown) {
  const actor = await requireActor("admin", "hr");
  if (!actor.ok) return actor;
  const parsed = closePayrollWeekSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  return refreshIfOutdated(await payroll.closePayrollWeek(await createClient(), parsed.data));
}

/** admin만 마감을 취소할 수 있다. 사유는 필수. */
export async function reopenPayrollWeek(input: unknown) {
  const actor = await requireActor("admin");
  if (!actor.ok) return actor;
  const parsed = reopenPayrollWeekSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  return refreshIfOutdated(await payroll.reopenPayrollWeek(await createClient(), parsed.data));
}
