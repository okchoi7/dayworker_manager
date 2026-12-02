import { z } from "zod";
import { isValidRrn } from "@/lib/security/rrn";

// 오류 메시지에는 입력 원문을 넣지 않는다.
export const PHONE_REGEX = /^01\d-\d{3,4}-\d{4}$/;
export const RRN_FORMAT_REGEX = /^\d{6}-\d{7}$/; // 체크섬은 isValidRrn으로 검증
export const WORK_DATE_REGEX = /^\d{4}\/\d{2}\/\d{2}$/;
export const HALF_HOUR_TIME_REGEX = /^([01]\d|2[0-3]):(00|30)$/;

export const halfHourTime = z.string().regex(HALF_HOUR_TIME_REGEX, "30분 단위 시간을 선택해 주세요.");

export const workerInputSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해 주세요.").max(50),
  phone: z.string().regex(PHONE_REGEX, "연락처 형식이 올바르지 않습니다."),
  rrn: z
    .string()
    .regex(RRN_FORMAT_REGEX, "주민등록번호 형식이 올바르지 않습니다.")
    .refine((v) => isValidRrn(v), "유효하지 않은 주민등록번호입니다."),
  workDate: z.string().regex(WORK_DATE_REGEX, "근무일자 형식이 올바르지 않습니다."),
  plannedStart: halfHourTime,
  plannedEnd: halfHourTime,
  bankId: z.string().min(1, "은행을 선택해 주세요."),
  accountNumber: z.string().regex(/^[0-9-]{6,30}$/, "계좌번호 형식이 올바르지 않습니다."),
  accountHolder: z.string().trim().min(1, "예금주를 입력해 주세요.").max(50),
});
export type WorkerInput = z.infer<typeof workerInputSchema>;
