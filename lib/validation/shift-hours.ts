import { z } from "zod";

import { calcTotalMinutes, calcWorkMinutes } from "@/lib/work-hours/calc";
import { halfHourTime } from "./worker-input";

/** 휴게시간 상한(분). 임시 값 */
export const MAX_BREAK_MINUTES = 480;
/** 한 번에 저장할 수 있는 건수. save_shift_hours 의 제한과 같다. */
export const MAX_SAVE_ROWS = 200;

const breakMessage = "휴게시간 범위를 확인해 주세요.";

// 종료가 시작보다 이르면 다음 날로 본다. 오류 메시지에는 입력 원문을 넣지 않는다.
export const shiftHoursSchema = z
  .object({
    shiftId: z.uuid(),
    /** 화면에서 본 값. 그 사이 바뀌었으면 저장하지 않는다. */
    updatedAt: z.iso.datetime({ offset: true }),
    actualStart: halfHourTime,
    actualEnd: halfHourTime,
    breakMinutes: z.number(breakMessage).int(breakMessage).min(0, breakMessage).max(MAX_BREAK_MINUTES, breakMessage),
  })
  .superRefine((row, ctx) => {
    if (calcTotalMinutes(row.actualStart, row.actualEnd) === null) {
      ctx.addIssue({ code: "custom", path: ["actualEnd"], message: "종료시간은 시작시간과 달라야 합니다." });
    } else if (calcWorkMinutes(row.actualStart, row.actualEnd, row.breakMinutes) === null) {
      ctx.addIssue({ code: "custom", path: ["breakMinutes"], message: "휴게시간은 총 근무시간보다 짧아야 합니다." });
    }
  });
export type ShiftHoursInput = z.infer<typeof shiftHoursSchema>;

export const saveShiftHoursSchema = z.object({
  rows: z
    .array(shiftHoursSchema)
    .min(1, "저장할 항목이 없습니다.")
    .max(MAX_SAVE_ROWS, `한 번에 ${MAX_SAVE_ROWS}건까지 저장할 수 있습니다.`)
    .refine((rows) => new Set(rows.map((row) => row.shiftId)).size === rows.length, "같은 근무 건이 중복되었습니다."),
});
export type SaveShiftHoursInput = z.infer<typeof saveShiftHoursSchema>;
