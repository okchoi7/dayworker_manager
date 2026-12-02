import { z } from "zod";

import { halfHourTime } from "./worker-input";

/** 휴게시간 상한(분). 임시 값 */
export const MAX_BREAK_MINUTES = 480;

export const shiftHoursSchema = z.object({
  shiftId: z.uuid(),
  actualStart: halfHourTime,
  actualEnd: halfHourTime,
  breakMinutes: z.number().int().min(0).max(MAX_BREAK_MINUTES, "휴게시간 범위를 확인해 주세요."),
});
export type ShiftHoursInput = z.infer<typeof shiftHoursSchema>;
// 종료 > 시작 검증은 자정 넘김 때문에 서버 로직(Task 015)에서 처리한다.
