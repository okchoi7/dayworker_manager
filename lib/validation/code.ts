import { z } from "zod";

// 폼은 이 스키마의 출력값을 Server Action에 넘기고 Action이 다시 검증한다.
// 따라서 출력값은 그대로 입력으로 다시 통과해야 한다(단위 변환은 lib/codes/service.ts에서 한다).

const date = z.iso.date("날짜를 YYYY-MM-DD 형식으로 입력해 주세요.");
const id = z.uuid();

const requiredText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} 입력해 주세요.`)
    .max(max, `${max}자 이하로 입력해 주세요.`);

/** 숫자 입력. 빈 문자열이 0으로 바뀌지 않도록 막는다. */
const numberInput = (message: string) =>
  z
    .union([z.number(), z.string().trim().min(1, message)], message)
    .pipe(z.coerce.number(message));

export const wageRateSchema = z.object({
  effectiveFrom: date,
  hourlyWage: numberInput("시급을 입력해 주세요.").pipe(
    z
      .number()
      .int("시급은 원 단위 정수로 입력해 주세요.")
      .positive("시급은 0보다 커야 합니다.")
      .max(1_000_000, "시급이 너무 큽니다."),
  ),
});
export type WageRateInput = z.infer<typeof wageRateSchema>;

export const insuranceRateSchema = z.object({
  effectiveFrom: date,
  /** 퍼센트 값. 0.9 = 0.9% */
  ratePercent: numberInput("요율을 입력해 주세요.").pipe(
    z
      .number()
      .min(0, "요율은 0 이상이어야 합니다.")
      .max(100, "요율은 100 이하여야 합니다.")
      .refine(
        (v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6,
        "소수점 셋째 자리까지 입력할 수 있습니다.",
      ),
  ),
});
export type InsuranceRateInput = z.infer<typeof insuranceRateSchema>;

export const deleteRateSchema = z.object({ kind: z.enum(["wage", "insurance"]), id });
export type DeleteRateInput = z.infer<typeof deleteRateSchema>;

const bankName = requiredText("은행명을", 50);

export const createBankSchema = z.object({
  code: z.string().trim().regex(/^\d{3}$/, "은행 코드는 숫자 3자리입니다."),
  name: bankName,
});
export type CreateBankInput = z.infer<typeof createBankSchema>;

export const updateBankSchema = z.object({ id, name: bankName, isActive: z.boolean() });
export type UpdateBankInput = z.infer<typeof updateBankSchema>;

export const holidaySchema = z.object({ holidayDate: date, name: requiredText("공휴일 이름을", 50) });
export type HolidayInput = z.infer<typeof holidaySchema>;

export const deleteHolidaySchema = z.object({ id });
export type DeleteHolidayInput = z.infer<typeof deleteHolidaySchema>;

export const employerInfoSchema = z.object({
  name: requiredText("회사명을", 100),
  representative: requiredText("대표자를", 50),
  address: requiredText("주소를", 200),
});
export type EmployerInfoInput = z.infer<typeof employerInfoSchema>;

export const paymentMemoSchema = z.object({ memo: requiredText("입금계좌표시내용을", 20) });
export type PaymentMemoInput = z.infer<typeof paymentMemoSchema>;
