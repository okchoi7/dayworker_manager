// 근무시간 입력의 계산 (순수 함수, 클라이언트에서도 사용). 시각은 "HH:mm".

import { legalBreakMinutes } from "@/lib/submission/work-hours";
import { HALF_HOUR_TIME_REGEX } from "@/lib/validation/worker-input";

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** 총 근무 분. 종료가 시작보다 이르면 다음 날로 본다. 형식 오류나 같은 시각이면 null. */
export function calcTotalMinutes(startTime: string, endTime: string): number | null {
  if (!HALF_HOUR_TIME_REGEX.test(startTime) || !HALF_HOUR_TIME_REGEX.test(endTime)) return null;
  if (startTime === endTime) return null;
  return (toMinutes(endTime) - toMinutes(startTime) + 24 * 60) % (24 * 60);
}

/** 휴게를 뺀 근무 분. 휴게가 0 이상의 정수가 아니거나 총 시간 이상이면 null. */
export function calcWorkMinutes(
  startTime: string,
  endTime: string,
  breakMinutes: number,
): number | null {
  const total = calcTotalMinutes(startTime, endTime);
  if (total === null) return null;
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes >= total) return null;
  return total - breakMinutes;
}

/** 신청 시간 채우기에 쓰는 휴게 기본값. 법정 최소 휴게가 총 시간 이상이면 0. */
export function defaultBreakMinutes(totalMinutes: number): number {
  const legal = legalBreakMinutes(totalMinutes);
  return legal < totalMinutes ? legal : 0;
}
