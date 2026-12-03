import { z } from "zod";

// 항목 다섯 개를 더해도 integer 컬럼을 넘지 않는 상한
const won = z
  .number()
  .int("원 단위 정수로 입력해 주세요.")
  .min(0, "0 이상이어야 합니다.")
  .max(100_000_000, "1억 원 이하로 입력해 주세요.");

/** 주 시작일(월요일) */
const weekStart = z.iso
  .date()
  .refine((value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1, "주 시작일은 월요일입니다.");

export const calculatePayrollSchema = z.object({
  weekStart,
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

export const closePayrollWeekSchema = z.object({
  weekStart,
  /** 화면에서 본 자료의 지문(payrollVersion) */
  version: z.string().regex(/^[0-9a-f]{64}$/),
  /** 근무시간 미입력 근로자를 빼고 마감하는 것을 확인했다. */
  acknowledgeMissing: z.boolean(),
});
export type ClosePayrollWeek = z.infer<typeof closePayrollWeekSchema>;

export const reopenPayrollWeekSchema = z.object({
  payrollWeekId: z.uuid(),
  /** 화면에서 본 마감 시각. 그 사이 다시 마감됐으면 취소하지 않는다. */
  closedAt: z.iso.datetime({ offset: true }),
  reason: z.string().trim().min(1, "취소 사유를 입력해 주세요.").max(500),
});
export type ReopenPayrollWeek = z.infer<typeof reopenPayrollWeekSchema>;
