import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { Database } from "@/lib/types/database";
import {
  getPayrollWeek,
  getReopenWarnings,
  loadPayrollSource,
  payrollVersion,
} from "./queries";

const shiftRow = (n: number, over: object = {}) => ({
  id: `s${n}`,
  worker_id: `w${n}`,
  work_date: "2026-11-10",
  status: "hours_entered",
  actual_start: "2026-11-10T00:00:00+00:00",
  actual_end: "2026-11-10T09:00:00+00:00",
  break_minutes: 60,
  updated_at: "2026-11-11T00:00:00+00:00",
  workers: { name: `근로자${n}`, phone: "01012345678" },
  ...over,
});

const submitted = (n: number) =>
  shiftRow(n, { status: "submitted", actual_start: null, actual_end: null, break_minutes: null });

/** 테이블별 행을 돌려주는 가짜 조회. range는 실제처럼 잘라 준다. */
function fakeClient(tables: Record<string, unknown[]>, failing?: string) {
  const from = (table: string) => {
    const rows = tables[table] ?? [];
    const error = table === failing ? { message: "x" } : null;
    const builder = {
      select: () => builder,
      eq: () => builder,
      neq: () => builder,
      gte: () => builder,
      lte: () => builder,
      order: () => builder,
      range: async (start: number, end: number) => ({
        data: error ? null : rows.slice(start, end + 1),
        error,
      }),
      maybeSingle: async () => ({ data: rows[0] ?? null, error }),
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient<Database>;
}

const rates = {
  wage_rates: [{ effective_from: "2026-01-01", hourly_wage: 10000 }],
  insurance_rates: [{ effective_from: "2026-01-01", rate: 0.009 }],
};

describe("loadPayrollSource", () => {
  it("응답 상한보다 많은 근무 건도 모두 읽는다", async () => {
    const shifts = Array.from({ length: 1201 }, (_, n) => shiftRow(n));
    const source = await loadPayrollSource(fakeClient({ ...rates, shifts }), "2026-11-12");
    expect(source.shifts).toHaveLength(1201);
    expect(source.week).toEqual({ start: "2026-11-09", end: "2026-11-15" });
  });

  it("주차가 없으면 none 이고 저장 항목을 읽지 않는다", async () => {
    const client = fakeClient({ ...rates, payroll_items: [{ id: "i1" }] });
    expect(await loadPayrollSource(client, "2026-11-09")).toMatchObject({
      status: "none",
      items: [],
    });
  });

  it.each(["payroll_weeks", "shifts", "wage_rates", "insurance_rates", "public_holidays"])(
    "%s 조회에 실패하면 throw",
    async (table) => {
      await expect(loadPayrollSource(fakeClient(rates, table), "2026-11-09")).rejects.toThrow();
    },
  );

  it("시간 입력 상태인데 시간이 비어 있으면 throw", async () => {
    const client = fakeClient({ ...rates, shifts: [shiftRow(1, { actual_end: null })] });
    await expect(loadPayrollSource(client, "2026-11-09")).rejects.toThrow();
  });
});

describe("getPayrollWeek", () => {
  it("미입력 근로자를 따로 알리고 연락처는 마스킹한다", async () => {
    const client = fakeClient({ ...rates, shifts: [shiftRow(1), submitted(2)] });
    const view = await getPayrollWeek(client, "2026-11-09");
    expect(view).toMatchObject({
      label: "11월 2주차",
      rows: [{ workerId: "w1", name: "근로자1", phone: "010-****-5678" }],
      missing: [{ shiftId: "s2", name: "근로자2", phone: "010-****-5678" }],
    });
    expect(JSON.stringify(view)).not.toContain("01012345678");
  });
});

describe("payrollVersion", () => {
  const load = async (shifts: unknown[]) =>
    payrollVersion(await loadPayrollSource(fakeClient({ ...rates, shifts }), "2026-11-09"));

  it("조회 순서와 무관하고 근무 건이 바뀌면 달라진다", async () => {
    const base = await load([shiftRow(1), submitted(2)]);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(await load([submitted(2), shiftRow(1)])).toBe(base);
    expect(await load([shiftRow(1)])).not.toBe(base);
    expect(
      await load([shiftRow(1, { updated_at: "2026-11-12T00:00:00+00:00" }), submitted(2)]),
    ).not.toBe(base);
  });
});

describe("getReopenWarnings", () => {
  const client = (results: Record<string, { count: number | null; error: unknown }>) => {
    const from = (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        then: (resolve: (value: unknown) => unknown) => resolve(results[table]),
      };
      return builder;
    };
    return { from } as unknown as SupabaseClient<Database>;
  };

  it("발송 성공과 다운로드 건수를 돌려준다", async () => {
    const results = {
      message_logs: { count: 2, error: null },
      audit_logs: { count: 1, error: null },
    };
    expect(await getReopenWarnings(client(results), "w")).toEqual({ sent: 2, downloaded: 1 });
  });

  it("확인하지 못하면 0이 아니라 null", async () => {
    const results = {
      message_logs: { count: 0, error: null },
      audit_logs: { count: null, error: { message: "x" } },
    };
    expect(await getReopenWarnings(client(results), "w")).toBeNull();
  });
});
