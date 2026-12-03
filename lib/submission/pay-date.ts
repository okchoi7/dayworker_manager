// 임금 지급일 (순수 함수). 근무주(월~일)의 다음 월요일로 본다(PRD 8장 가정, U-02). 공휴일은 보정하지 않는다.

/** workDate, 반환값 모두 YYYY-MM-DD */
export function payDateFor(workDate: string): string {
  const date = new Date(`${workDate}T00:00:00Z`);
  // 일요일 0 ~ 토요일 6. 월요일 근무는 같은 날이 아니라 7일 뒤다.
  const daysToNextMonday = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + daysToNextMonday);
  return date.toISOString().slice(0, 10);
}
