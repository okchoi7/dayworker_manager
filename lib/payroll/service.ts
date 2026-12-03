import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import type { Database } from "@/lib/types/database";
import type {
  CalculatePayrollInput,
  ClosePayrollWeek,
  PayrollItemEdit,
  ReopenPayrollWeek,
} from "@/lib/validation/payroll-edit";

import { recalcWorkerIds } from "./close";
import { computeTotals, type PayAmounts } from "./pay";
import { buildPayrollPreviews } from "./preview";
import { loadPayrollSource, payrollVersion } from "./queries";

// 급여 쓰기. client는 로그인한 hr/admin의 클라이언트이며 RLS가 적용된다.
// 마감 주차 차단, 주차/근무 건 상태, 수정 이력은 DB도 보장한다(20260101001600_payroll_calculation.sql).

type Client = SupabaseClient<Database>;
type DbError = { message: string; code?: string; details?: string | null };

const closed = () => fail("LOCKED", "급여가 마감된 주차는 수정할 수 없습니다.");
const changed = () =>
  fail("CONFLICT", "그 사이 자료가 변경되었습니다. 최신 내용을 확인한 뒤 다시 시도해 주세요.");
const internal = () => fail("INTERNAL", "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
const notCalculated = () => fail("INVALID_STATE", "계산해 저장한 급여가 없어 마감할 수 없습니다.");
const recalcRequired = () =>
  fail("INVALID_STATE", "다시 계산해야 하는 근로자가 있습니다. 급여를 계산한 뒤 마감해 주세요.");

/** 음수가 되는 근로자는 fieldErrors.workerId 로 알려 화면이 이름을 붙인다. */
function dbFailure(error: DbError) {
  switch (error.message) {
    case "PAYROLL_WEEK_CLOSED":
      return closed();
    case "PAYROLL_SOURCE_CHANGED":
      return changed();
    case "PAYROLL_MANUAL_ITEMS":
      return fail("CONFLICT", "수기 수정한 항목이 있습니다. 유지할지 덮어쓸지 선택해 주세요.");
    case "PAYROLL_NOT_CALCULATED":
      return notCalculated();
    case "PAYROLL_RECALC_REQUIRED":
      return recalcRequired();
    case "PAYROLL_NOT_CLOSED":
      return fail("INVALID_STATE", "마감된 주차가 아닙니다.");
    case "PAYROLL_REOPEN_REASON_REQUIRED":
      return fail("VALIDATION", "취소 사유를 입력해 주세요.", {
        reason: ["취소 사유는 1자 이상 500자 이하로 입력해 주세요."],
      });
    case "PAYROLL_NO_SHIFTS":
      return fail("INVALID_STATE", "계산할 근무 건이 없습니다.");
    case "PAYROLL_NEGATIVE_NET":
      return fail(
        "VALIDATION",
        "예수금이 지급액보다 큰 근로자가 있습니다. 예수금을 먼저 수정해 주세요.",
        error.details ? { workerId: [error.details] } : undefined,
      );
  }
  if (error.code === "42501") return fail("FORBIDDEN", "권한이 없습니다.");
  return internal();
}

/** 화면 값이 아니라 지금의 DB 자료로 계산해 저장한다. saved는 저장한 항목, kept는 유지한 수기 항목 수. */
export async function calculatePayrollWeek(
  client: Client,
  { weekStart, manualMode }: CalculatePayrollInput,
): Promise<ActionResult<{ saved: number; kept: number }>> {
  const source = await loadPayrollSource(client, weekStart).catch(() => null);
  if (!source) return internal();
  if (source.status === "closed") return closed();
  if (source.shifts.length === 0) return fail("INVALID_STATE", "계산할 근무 건이 없습니다.");

  const items = [];
  for (const row of buildPayrollPreviews(weekStart, source.shifts, source.items, source.rates)) {
    const result = row.computed;
    if (!result) return fail("INVALID_STATE", row.error ?? "급여를 계산할 수 없습니다.");
    items.push({
      worker_id: row.workerId,
      day_hours: result.dayHours,
      night_hours: result.nightHours,
      overtime_hours: result.overtimeHours,
      holiday_hours: result.holidayHours,
      base_pay: result.basePay,
      weekly_holiday_pay: result.weeklyHolidayPay,
      night_pay: result.nightPay,
      overtime_pay: result.overtimePay,
      holiday_pay: result.holidayPay,
      gross_pay: result.grossPay,
      employment_insurance: result.employmentInsurance,
      applied_wage: result.appliedWage,
      applied_ins_rate: result.appliedInsRate,
    });
  }

  const { data, error } = await client.rpc("save_payroll_calculation", {
    p_week_start: weekStart,
    p_shifts: source.shifts.map((shift) => ({ shift_id: shift.id, updated_at: shift.updatedAt })),
    p_items: items,
    p_manual_mode: manualMode ?? null,
  });
  return error ? dbFailure(error) : ok(data);
}

/**
 * 급여 항목과 예수금 수기 저장. 총급여, 고용보험, 차인지급액은 저장된 요율로 다시 만든다.
 * 급여 항목이 바뀌면 수기 수정으로 표시한다(예수금만 바꾸면 표시하지 않는다).
 */
export async function updatePayrollItem(
  client: Client,
  input: PayrollItemEdit,
): Promise<ActionResult> {
  const { data: item, error: readError } = await client
    .from("payroll_items")
    .select(
      "updated_at, base_pay, weekly_holiday_pay, night_pay, overtime_pay, holiday_pay, applied_ins_rate, is_manually_edited",
    )
    .eq("id", input.payrollItemId)
    .maybeSingle();
  if (readError) return internal();
  if (!item) return fail("NOT_FOUND", "급여 항목을 찾을 수 없습니다.");
  if (item.updated_at !== input.updatedAt) return changed();

  const amounts: PayAmounts = {
    basePay: input.basePay,
    weeklyHolidayPay: input.weeklyHolidayPay,
    nightPay: input.nightPay,
    overtimePay: input.overtimePay,
    holidayPay: input.holidayPay,
    deduction: input.deduction,
  };
  const totals = computeTotals(amounts, item.applied_ins_rate);
  if (!totals) {
    return fail("VALIDATION", "예수금이 지급액보다 클 수 없습니다.", {
      deduction: ["총급여에서 고용보험을 뺀 금액 이하로 입력해 주세요."],
    });
  }

  const payEdited =
    item.base_pay !== input.basePay ||
    item.weekly_holiday_pay !== input.weeklyHolidayPay ||
    item.night_pay !== input.nightPay ||
    item.overtime_pay !== input.overtimePay ||
    item.holiday_pay !== input.holidayPay;

  const { data, error } = await client
    .from("payroll_items")
    .update({
      base_pay: input.basePay,
      weekly_holiday_pay: input.weeklyHolidayPay,
      night_pay: input.nightPay,
      overtime_pay: input.overtimePay,
      holiday_pay: input.holidayPay,
      deduction: input.deduction,
      gross_pay: totals.grossPay,
      employment_insurance: totals.employmentInsurance,
      net_pay: totals.netPay,
      is_manually_edited: item.is_manually_edited || payEdited,
    })
    .eq("id", input.payrollItemId)
    // 읽은 뒤에 바뀌었으면 덮어쓰지 않는다.
    .eq("updated_at", input.updatedAt)
    .select("id");
  if (error) return dbFailure(error);
  return data.length === 0 ? changed() : ok();
}

/**
 * 마감 확정. client는 로그인한 hr/admin의 클라이언트.
 * 화면에서 본 자료와 지금 자료가 같고 다시 계산할 것이 없을 때만 마감한다. 감사 로그는 DB가 남긴다.
 */
export async function closePayrollWeek(
  client: Client,
  { weekStart, version, acknowledgeMissing }: ClosePayrollWeek,
): Promise<ActionResult<{ headcount: number }>> {
  const source = await loadPayrollSource(client, weekStart).catch(() => null);
  if (!source) return internal();
  if (source.status === "closed") return fail("LOCKED", "이미 마감된 주차입니다.");
  if (source.status !== "draft" || source.items.length === 0) return notCalculated();
  if (payrollVersion(source) !== version) return changed();

  const previews = buildPayrollPreviews(weekStart, source.shifts, source.items, source.rates);
  if (recalcWorkerIds(previews, source.shifts).length > 0) return recalcRequired();
  if (source.missing.length > 0 && !acknowledgeMissing) {
    return fail("INVALID_STATE", "근무시간 미입력 근로자를 확인한 뒤 마감해 주세요.");
  }

  const { data, error } = await client.rpc("close_payroll_week", {
    p_week_start: weekStart,
    p_shifts: [
      ...source.shifts.map((shift) => ({ shift_id: shift.id, updated_at: shift.updatedAt })),
      ...source.missing.map((shift) => ({ shift_id: shift.shiftId, updated_at: shift.updatedAt })),
    ],
    p_items: source.items.map((item) => ({ item_id: item.id, updated_at: item.updated_at })),
  });
  return error ? dbFailure(error) : ok({ headcount: data.headcount });
}

/** 마감 취소. client는 로그인한 admin의 클라이언트. reverted는 '시간 입력됨'으로 되돌린 근무 건 수. */
export async function reopenPayrollWeek(
  client: Client,
  { payrollWeekId, closedAt, reason }: ReopenPayrollWeek,
): Promise<ActionResult<{ reverted: number }>> {
  const { data, error } = await client.rpc("reopen_payroll_week", {
    p_week_id: payrollWeekId,
    p_closed_at: closedAt,
    p_reason: reason,
  });
  return error ? dbFailure(error) : ok({ reverted: data.reverted });
}
