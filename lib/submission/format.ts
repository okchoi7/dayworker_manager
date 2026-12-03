// 근로자 입력 화면용 표시 형식 (순수 함수, 클라이언트에서도 사용).

const digitsOf = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

/** 입력 중에도 쓸 수 있는 000-0000-0000 형식. 10자리는 000-000-0000. */
export function formatPhone(value: string): string {
  const d = digitsOf(value, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  const middle = d.length === 11 ? 7 : 6;
  return `${d.slice(0, 3)}-${d.slice(3, middle)}-${d.slice(middle)}`;
}

/** 000000-0000000 형식 */
export function formatRrn(value: string): string {
  const d = digitsOf(value, 13);
  return d.length <= 6 ? d : `${d.slice(0, 6)}-${d.slice(6)}`;
}

/** "00:00" ~ "23:30" */
export const HALF_HOUR_OPTIONS: readonly string[] = Array.from({ length: 48 }, (_, i) => {
  const hour = String(Math.floor(i / 2)).padStart(2, "0");
  return `${hour}:${i % 2 === 0 ? "00" : "30"}`;
});
