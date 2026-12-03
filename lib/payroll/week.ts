// 근무주간 계산 (순수 함수). U-02 가정: 월요일~일요일, 주 시작일(월요일)이 키다.
// "11월 2주차" 라벨은 Task 017에서 이 파일에 추가한다.

export type WeekRange = { start: string; end: string };

/** date(YYYY-MM-DD)가 속한 주의 월요일과 일요일 */
export function weekRangeOf(date: string): WeekRange {
  const value = new Date(`${date}T00:00:00Z`);
  // 2월 30일처럼 다음 달로 넘어가는 날짜도 거부한다.
  if (Number.isNaN(value.getTime()) || value.toISOString().slice(0, 10) !== date) {
    throw new Error("날짜 형식이 올바르지 않습니다.");
  }
  // 일요일 0 ~ 토요일 6 → 월요일부터 지난 일수
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
  const start = value.toISOString().slice(0, 10);
  value.setUTCDate(value.getUTCDate() + 6);
  return { start, end: value.toISOString().slice(0, 10) };
}
