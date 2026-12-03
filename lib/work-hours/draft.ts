// 근무시간 입력 화면의 행별 입력값 판정 (순수 함수, 클라이언트에서 사용).

import { MAX_BREAK_MINUTES } from "@/lib/validation/shift-hours";
import { calcTotalMinutes, calcWorkMinutes, defaultBreakMinutes } from "./calc";

/** 입력 중인 값. 빈 문자열은 미입력 */
export type Draft = { start: string; end: string; breakText: string };

type SavedHours = {
  actualStart: string | null;
  actualEnd: string | null;
  breakMinutes: number | null;
};

export const EMPTY_DRAFT: Draft = { start: "", end: "", breakText: "" };

export function toDraft(row: SavedHours): Draft {
  return {
    start: row.actualStart ?? "",
    end: row.actualEnd ?? "",
    breakText: row.breakMinutes?.toString() ?? "",
  };
}

export const isSameDraft = (a: Draft, b: Draft) =>
  a.start === b.start && a.end === b.end && a.breakText === b.breakText;

export const isEmptyDraft = (draft: Draft) => isSameDraft(draft, EMPTY_DRAFT);

const parseBreak = (text: string) => (/^\d+$/.test(text) ? Number(text) : null);

/** 휴게를 뺀 근무 분. 입력이 모자라거나 잘못되면 null */
export function draftWorkMinutes(draft: Draft): number | null {
  const breakMinutes = parseBreak(draft.breakText);
  if (breakMinutes === null || breakMinutes > MAX_BREAK_MINUTES) return null;
  return calcWorkMinutes(draft.start, draft.end, breakMinutes);
}

/** 저장할 수 없는 이유. 저장할 수 있으면 null */
export function draftError(draft: Draft): string | null {
  if (!draft.start || !draft.end || !draft.breakText) return "시작, 종료, 휴게를 모두 입력해 주세요.";
  const total = calcTotalMinutes(draft.start, draft.end);
  if (total === null) return "종료시간은 시작시간과 달라야 합니다.";
  const breakMinutes = parseBreak(draft.breakText);
  if (breakMinutes === null || breakMinutes > MAX_BREAK_MINUTES) {
    return `휴게는 0~${MAX_BREAK_MINUTES}분의 정수로 입력해 주세요.`;
  }
  if (breakMinutes >= total) return "휴게시간은 총 근무시간보다 짧아야 합니다.";
  return null;
}

/** 신청 시간을 그대로 옮기고 휴게 기본값(U-03)을 넣는다. */
export function plannedDraft(row: { plannedStart: string; plannedEnd: string }): Draft {
  const total = calcTotalMinutes(row.plannedStart, row.plannedEnd);
  return {
    start: row.plannedStart,
    end: row.plannedEnd,
    breakText: total === null ? "" : String(defaultBreakMinutes(total)),
  };
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}
