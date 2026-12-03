// 행사일(YYYY-MM-DD)과 시각(HH:mm)을 한국 시간 timestamptz 문자열로 바꾼다 (순수 함수).

function nextDay(date: string): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

/** 종료 시각이 시작 시각 이하이면 다음 날에 끝나는 것으로 본다(같은 시각은 입력 검증에서 거부). */
export function toPlannedRange(date: string, startTime: string, endTime: string) {
  const endDate = endTime <= startTime ? nextDay(date) : date;
  return {
    start: `${date}T${startTime}:00+09:00`,
    end: `${endDate}T${endTime}:00+09:00`,
  };
}
