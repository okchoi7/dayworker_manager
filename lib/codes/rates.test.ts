import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/types/database";
import { getInsuranceRateAt, getWageRateAt, pickEffective, todayInSeoul } from "./rates";

// 입력 순서에 의존하지 않도록 일부러 섞어 둔다.
const history = [
  { effective_from: "2027-01-01", hourly_wage: 11500 },
  { effective_from: "2000-01-01", hourly_wage: 10900 },
  { effective_from: "2028-01-01", hourly_wage: 12000 },
];

describe("pickEffective", () => {
  it.each([
    ["2026-12-31", 10900], // 적용일 전날
    ["2027-01-01", 11500], // 적용일 당일
    ["2027-12-31", 11500], // 미래 행 제외
    ["2028-01-01", 12000],
    ["2000-01-01", 10900],
  ])("%s -> %d", (date, wage) => {
    expect(pickEffective(history, date)?.hourly_wage).toBe(wage);
  });

  it("적용할 행이 없으면 null", () => {
    expect(pickEffective(history, "1999-12-31")).toBeNull();
    expect(pickEffective([], "2027-01-01")).toBeNull();
  });
});

describe("todayInSeoul", () => {
  it("UTC 15:00부터 서울은 다음 날이다", () => {
    expect(todayInSeoul(new Date("2026-12-31T14:59:59Z"))).toBe("2026-12-31");
    expect(todayInSeoul(new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
  });
});

/** 조회 체인을 기록하고 마지막에 result를 돌려주는 가짜 클라이언트 */
function fakeClient(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn(() => query),
    lte: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn().mockResolvedValue(result),
  };
  const from = vi.fn(() => query);
  return { client: { from } as unknown as SupabaseClient<Database>, from, query };
}

describe.each([
  ["getWageRateAt", getWageRateAt, "wage_rates", "hourly_wage", 11500],
  ["getInsuranceRateAt", getInsuranceRateAt, "insurance_rates", "rate", 0.009],
] as const)("%s", (_name, getAt, table, column, value) => {
  it("기준일 이하의 가장 최근 행 1건을 조회한다", async () => {
    const { client, from, query } = fakeClient({ data: { [column]: value }, error: null });
    expect(await getAt(client, "2027-03-02")).toBe(value);
    expect(from).toHaveBeenCalledWith(table);
    expect(query.select).toHaveBeenCalledWith(column);
    expect(query.lte).toHaveBeenCalledWith("effective_from", "2027-03-02");
    expect(query.order).toHaveBeenCalledWith("effective_from", { ascending: false });
    expect(query.limit).toHaveBeenCalledWith(1);
  });

  it("적용할 행이 없으면 throw", async () => {
    const { client } = fakeClient({ data: null, error: null });
    await expect(getAt(client, "1999-12-31")).rejects.toThrow("1999-12-31");
  });

  it("조회 오류는 throw (DB 메시지를 노출하지 않는다)", async () => {
    const { client } = fakeClient({ data: null, error: { message: "db detail" } });
    await expect(getAt(client, "2027-03-02")).rejects.toThrow("조회하지 못했습니다");
    await expect(getAt(client, "2027-03-02")).rejects.not.toThrow("db detail");
  });
});
