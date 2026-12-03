// 근무 건을 근무일별 시간(분)으로 집계한다 (순수 함수).
//
// 가정
// - U-04: 연장은 하루 8시간 초과분(같은 근무일의 여러 건은 합산), 야간은 22:00~06:00.
// - 휴게는 시각 없이 분만 입력되므로 주간에서 먼저 빼고, 모자라면 야간에서 뺀다.
// - 자정을 넘는 근무는 전부 근무 시작일(workDate)에 속한다. 휴일 판정도 시작일 기준이다.

export type WorkedShift = {
  /** 근무일 YYYY-MM-DD */
  workDate: string;
  /** 실근무 시작/종료 (ISO 8601, timestamptz) */
  actualStart: string;
  actualEnd: string;
  breakMinutes: number;
};

export type DailyMinutes = {
  date: string;
  /** 휴게를 뺀 총 근로 */
  workedMinutes: number;
  nightMinutes: number;
  overtimeMinutes: number;
  holidayMinutes: number;
};

const DAY = 24 * 60;
const DAILY_LIMIT = 8 * 60;
// 근무일 0시부터의 분. 시작은 당일 안이고 길이는 24시간 미만이라 세 구간이면 충분하다.
const NIGHT_WINDOWS = [
  [0, 6 * 60],
  [22 * 60, DAY + 6 * 60],
  [DAY + 22 * 60, 2 * DAY],
] as const;

function splitShift({ workDate, actualStart, actualEnd, breakMinutes }: WorkedShift) {
  // 한국은 서머타임이 없어 +09:00 고정이다.
  const midnight = Date.parse(`${workDate}T00:00:00+09:00`);
  const start = (Date.parse(actualStart) - midnight) / 60000;
  const end = (Date.parse(actualEnd) - midnight) / 60000;
  const length = end - start;
  // 파싱에 실패하면 NaN 이라 정수 검사에서 걸린다.
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error(`${workDate} 근무 시각이 올바르지 않습니다.`);
  }
  if (start < 0 || start >= DAY || length <= 0 || length >= DAY) {
    throw new Error(`${workDate} 근무 시각의 범위가 올바르지 않습니다.`);
  }
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes >= length) {
    throw new Error(`${workDate} 휴게시간이 올바르지 않습니다.`);
  }

  const rawNight = NIGHT_WINDOWS.reduce(
    (sum, [from, to]) => sum + Math.max(0, Math.min(end, to) - Math.max(start, from)),
    0,
  );
  const breakFromNight = Math.max(0, breakMinutes - (length - rawNight));
  return { worked: length - breakMinutes, night: rawNight - breakFromNight };
}

/** 근무일 오름차순의 일별 집계 */
export function aggregateDailyMinutes(
  shifts: readonly WorkedShift[],
  holidays: ReadonlySet<string>,
): DailyMinutes[] {
  const days = new Map<string, { worked: number; night: number }>();
  for (const shift of shifts) {
    const { worked, night } = splitShift(shift);
    const day = days.get(shift.workDate) ?? { worked: 0, night: 0 };
    days.set(shift.workDate, { worked: day.worked + worked, night: day.night + night });
  }

  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { worked, night }]) => ({
      date,
      workedMinutes: worked,
      nightMinutes: night,
      overtimeMinutes: Math.max(0, worked - DAILY_LIMIT),
      holidayMinutes: holidays.has(date) ? worked : 0,
    }));
}
