import { z } from "zod";

// 항목 다섯 개를 더해도 integer 컬럼을 넘지 않는 상한
const won = z
  .number()
  .int("원 단위 정수로 입력해 주세요.")
  .min(0, "0 이상이어야 합니다.")
  .max(100_000_000, "1억 원 이하로 입력해 주세요.");

export const calculatePayrollSchema = z.object({
  /** 주 시작일(월요일) */
  weekStart: z.iso
    .date()
    .refine((value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1, "주 시작일은 월요일입니다."),
  /** 수기 수정 항목 처리. 없으면 해당 항목이 있을 때 거부한다. */
  manualMode: z.enum(["keep", "overwrite"]).optional(),
});
export type CalculatePayrollInput = z.infer<typeof calculatePayrollSchema>;

export const payrollItemEditSchema = z.object({
  payrollItemId: z.uuid(),
  /** 화면에서 본 값. 그 사이 바뀌었으면 저장하지 않는다. */
  updatedAt: z.iso.datetime({ offset: true }),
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
