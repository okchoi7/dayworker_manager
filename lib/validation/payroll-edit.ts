import { z } from "zod";

const won = z.number().int("원 단위 정수로 입력해 주세요.").min(0, "0 이상이어야 합니다.");

export const payrollItemEditSchema = z.object({
  payrollItemId: z.uuid(),
  basePay: won,
  weeklyHolidayPay: won,
  nightPay: won,
  overtimePay: won,
  holidayPay: won,
  deduction: won,
});
export type PayrollItemEdit = z.infer<typeof payrollItemEditSchema>;

export const reopenPayrollWeekSchema = z.object({
  payrollWeekId: z.uuid(),
  reason: z.string().trim().min(1, "취소 사유를 입력해 주세요.").max(500),
});
export type ReopenPayrollWeek = z.infer<typeof reopenPayrollWeekSchema>;
