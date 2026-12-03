import { z } from "zod";

import { EVENT_STATUSES } from "@/lib/domain/status";

// 폼은 이 스키마의 출력값을 Server Action에 넘기고 Action이 다시 검증한다.
// 따라서 출력값은 그대로 입력으로 다시 통과해야 한다.

/** 등록 폼 기본값. events 테이블의 default와 같다. */
export const DEFAULT_WORK_PLACE = "호텔식음료팀 연회장";
export const DEFAULT_WORK_TASK = "홀서빙";

const requiredText = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} 입력해 주세요.`)
    .max(100, "100자 이하로 입력해 주세요.");

const headcountMessage = "예상 인원은 0 이상의 정수로 입력해 주세요.";

/** 선택 입력. 빈 값은 0이 아니라 null이다. */
const headcount = z
  .union([z.number(), z.string().trim(), z.null()], headcountMessage)
  .transform((value) => (value === "" || value === null ? null : Number(value)))
  .pipe(
    z
      .number(headcountMessage)
      .int(headcountMessage)
      .min(0, headcountMessage)
      .max(10_000, "예상 인원이 너무 큽니다.")
      .nullable(),
  );

export const eventSchema = z.object({
  name: requiredText("행사명을"),
  eventDate: z.iso.date("날짜를 YYYY-MM-DD 형식으로 입력해 주세요."),
  workPlace: requiredText("근무장소를"),
  workTask: requiredText("업무를"),
  expectedHeadcount: headcount,
});
export type EventInput = z.infer<typeof eventSchema>;

/** updatedAt은 화면에서 본 값. 그 사이 행사가 바뀌었으면 저장하지 않는다. */
export const updateEventSchema = eventSchema.extend({
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

/** from은 화면에서 본 상태. 그 사이 바뀌었으면 전환하지 않는다. */
export const eventStatusSchema = z.object({
  id: z.uuid(),
  from: z.enum(EVENT_STATUSES),
  to: z.enum(EVENT_STATUSES),
});
export type EventStatusInput = z.infer<typeof eventStatusSchema>;

/** updatedAt은 화면에서 본 값. 그 사이 행사가 바뀌었으면 재발급하지 않는다. */
export const reissueQrSchema = z.object({
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type ReissueQrInput = z.infer<typeof reissueQrSchema>;
