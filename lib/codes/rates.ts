// 날짜별 적용 시급/고용보험 요율 조회. 날짜는 모두 "YYYY-MM-DD" 문자열이다.
// 적용값은 effective_from <= date 인 행 중 가장 최근 것이다.
// 급여 금액에 쓰이므로 값이 없거나 조회에 실패하면 기본값으로 대체하지 않고 throw 한다.

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/types/database";

type Client = SupabaseClient<Database>;

/** 이미 읽어 온 이력에서 date에 적용되는 행을 고른다. 없으면 null. */
export function pickEffective<T extends { effective_from: string }>(
  rows: readonly T[],
  date: string,
): T | null {
  let picked: T | null = null;
  for (const row of rows) {
    if (row.effective_from > date) continue;
    if (!picked || row.effective_from > picked.effective_from) picked = row;
  }
  return picked;
}

/** 저장된 요율(비율)을 화면 표시용 퍼센트로 바꾼다. 0.009 -> 0.9 */
export function rateToPercent(rate: number): number {
  return Math.round(rate * 100000) / 1000;
}

/** 한국 시간 기준 오늘 날짜 */
export function todayInSeoul(now: Date = new Date()): string {
  // en-CA 로캘은 YYYY-MM-DD 형식이다.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** date에 적용되는 시급(원) */
export async function getWageRateAt(client: Client, date: string): Promise<number> {
  const { data, error } = await client
    .from("wage_rates")
    .select("hourly_wage")
    .lte("effective_from", date)
    .order("effective_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("시급을 조회하지 못했습니다.");
  if (!data) throw new Error(`${date}에 적용할 시급이 없습니다.`);
  return data.hourly_wage;
}

/** date에 적용되는 고용보험 요율(비율. 0.009 = 0.9%) */
export async function getInsuranceRateAt(client: Client, date: string): Promise<number> {
  const { data, error } = await client
    .from("insurance_rates")
    .select("rate")
    .lte("effective_from", date)
    .order("effective_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("고용보험 요율을 조회하지 못했습니다.");
  if (!data) throw new Error(`${date}에 적용할 고용보험 요율이 없습니다.`);
  return data.rate;
}
