// 계약서에 표시하는 근로시간 계산 (순수 함수). 급여 계산(Task 017)은 담당자가 입력한 휴게시간을 쓴다.

const HALF_HOUR_MS = 30 * 60 * 1000;
/** 이 시간 이상이면 긴 휴게를 적용한다. */
const LONG_SHIFT_MINUTES = 8 * 60;

export type ContractHours = {
  totalMinutes: number;
  breakMinutes: number;
  workMinutes: number;
};

/** 법정 최소 휴게(U-03 가정: 총 8시간 이상 60분, 미만 30분). */
export function legalBreakMinutes(totalMinutes: number): number {
  return totalMinutes >= LONG_SHIFT_MINUTES ? 60 : 30;
}

/** 30분 단위 시각만 받는다. 한국 시간(+09:00)도 같은 경계에 놓인다. */
function toHalfHourMs(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms) || ms % HALF_HOUR_MS !== 0) {
    throw new Error("근무 시각은 30분 단위여야 합니다.");
  }
  return ms;
}

/**
 * 총 시간에서 법정 최소 휴게를 뺀다(U-03 가정: 총 8시간 이상 60분, 미만 30분).
 * 자정을 넘는 근무는 종료 시각의 날짜가 다음 날이어야 한다.
 */
export function calcContractHours(startIso: string, endIso: string): ContractHours {
  const totalMinutes = (toHalfHourMs(endIso) - toHalfHourMs(startIso)) / 60_000;
  if (totalMinutes <= 0) throw new Error("근무 종료는 시작보다 뒤여야 합니다.");

  const breakMinutes = legalBreakMinutes(totalMinutes);
  return { totalMinutes, breakMinutes, workMinutes: totalMinutes - breakMinutes };
}
