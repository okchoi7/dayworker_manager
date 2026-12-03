import { z } from "zod";
import { isValidRrn } from "@/lib/security/rrn";

// 폼은 이 스키마의 출력값을 Server Action에 넘기고 Action이 다시 검증한다.
// 따라서 출력값은 그대로 입력으로 다시 통과해야 한다. 오류 메시지에는 입력 원문을 넣지 않는다.
// 근무일자는 서버가 행사일로 정하고, 예금주는 이름을 그대로 쓰므로 입력받지 않는다.
export const PHONE_REGEX = /^01\d-\d{3,4}-\d{4}$/;
export const RRN_FORMAT_REGEX = /^\d{6}-\d{7}$/; // 체크섬은 isValidRrn으로 검증
export const ACCOUNT_DIGITS_REGEX = /^\d{6,20}$/;
export const HALF_HOUR_TIME_REGEX = /^([01]\d|2[0-3]):(00|30)$/;

export const halfHourTime = z.string().regex(HALF_HOUR_TIME_REGEX, "30분 단위 시간을 선택해 주세요.");

const accountMessage = "계좌번호는 숫자 6~20자리로 입력해 주세요.";

export const workerInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "이름을 입력해 주세요.")
      .max(50, "이름은 50자 이하로 입력해 주세요."),
    phone: z.string().regex(PHONE_REGEX, "연락처 형식이 올바르지 않습니다."),
    rrn: z
      .string()
      .regex(RRN_FORMAT_REGEX, "주민등록번호 형식이 올바르지 않습니다.")
      .refine((v) => isValidRrn(v), "유효하지 않은 주민등록번호입니다."),
    plannedStart: halfHourTime,
    plannedEnd: halfHourTime,
    bankId: z.uuid("은행을 선택해 주세요."),
    /** 하이픈과 공백은 지우고 숫자만 남긴다. */
    accountNumber: z
      .string()
      .transform((v) => v.replace(/[-\s]/g, ""))
      .pipe(z.string().regex(ACCOUNT_DIGITS_REGEX, accountMessage)),
  })
  .refine((v) => v.plannedStart !== v.plannedEnd, {
    path: ["plannedEnd"],
    message: "종료시간은 시작시간과 달라야 합니다.",
  });
export type WorkerInput = z.infer<typeof workerInputSchema>;
