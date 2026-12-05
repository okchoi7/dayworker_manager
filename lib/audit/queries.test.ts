import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { Database } from "@/lib/types/database";
import { listAuditActors, listAuditLogs } from "./queries";

type Row = Record<string, unknown>;
type Call = { table: string; method: string; args: unknown[] };
type Result = { data: Row[] | null; count?: number | null; error: unknown };

/** 호출을 기록하고 table 별 결과를 돌려주는 가짜 클라이언트. .in 은 실제로 거른다. */
function fakeClient(tables: Record<string, Row[]>, override?: (table: string, head: boolean) => Result | undefined) {
  const calls: Call[] = [];
  const from = (table: string) => {
    let rows = tables[table] ?? [];
    let head = false;
    const builder: Record<string, unknown> = {
      then: (resolve: (result: Result) => unknown) =>
        resolve(
          override?.(table, head) ?? {
            data: head ? null : rows,
            count: rows.length,
            error: null,
          },
        ),
    };
    for (const method of ["select", "order", "range", "gte", "lt", "eq", "is", "in"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        if (method === "select") head = Boolean((args[1] as { head?: boolean })?.head);
        if (method === "in") {
          rows = rows.filter((row) => (args[1] as unknown[]).includes(row[args[0] as string]));
        }
        return builder;
      };
    }
    return builder;
  };
  return { client: { from } as unknown as SupabaseClient<Database>, calls };
}

const log = (id: string, action: string, table: string | null, targetId: string | null, extra: Row = {}) => ({
  id,
  created_at: "2026-12-01T00:00:00+00:00",
  actor_id: "admin-id",
  action,
  target_table: table,
  target_id: targetId,
  meta: {},
  ...extra,
});

const tables = {
  profiles: [
    { user_id: "admin-id", name: "관리자A" },
    { user_id: "staff-id", name: "직원B" },
  ],
  workers: [{ id: "w1", name: "근로자C" }],
  events: [{ id: "e1", name: "송년회" }],
  payroll_weeks: [{ id: "pw1", week_start: "2026-11-09" }],
  payroll_items: [{ id: "pi1", payroll_week_id: "pw1", workers: { name: "근로자C" } }],
  contracts: [{ id: "c1", shift_id: "s1" }],
  shifts: [{ id: "s1", work_date: "2026-11-10", workers: { name: "근로자C" } }],
};

describe("listAuditLogs", () => {
  it("사용자와 대상 이름을 붙인다", async () => {
    const { client, calls } = fakeClient({
      ...tables,
      audit_logs: [
        log("1", "user.activate", "profiles", "staff-id"),
        log("2", "pii.decrypt", "workers", "w1"),
        log("3", "event.qr_reissue", "events", "e1"),
        log("4", "payroll.close", "payroll_weeks", "pw1"),
        log("5", "payroll.edit", "payroll_items", "pi1"),
        log("6", "contract.view", "contracts", "c1"),
        log("7", "code.change", "wage_rates", "gone"),
      ],
    });
    const page = await listAuditLogs(client, { page: 1 });

    expect(page.rows.map((row) => row.target)).toEqual([
      "직원 직원B",
      "근로자 근로자C",
      "행사 송년회",
      "2026년 11월 2주차 급여",
      "근로자C · 2026년 11월 2주차 급여",
      "근로자C · 2026-11-10 계약서",
      "시급",
    ]);
    expect(page.rows[0]).toMatchObject({ actorName: "관리자A", actionLabel: "계정 재활성화" });
    expect(page).toMatchObject({ total: 7, page: 1, pageCount: 1 });
    // 근로자는 id 와 이름만 읽는다.
    expect(calls.filter((c) => c.table === "workers" && c.method === "select")).toEqual([
      { table: "workers", method: "select", args: ["id, name"] },
    ]);
  });

  it("삭제된 대상, 비어 있는 행위자, 프로필 없는 행위자", async () => {
    const { client } = fakeClient({
      audit_logs: [
        log("1", "payroll.edit", "payroll_items", "gone", { actor_id: null }),
        log("2", "contract.view", "contracts", "gone", { actor_id: "abcdefgh-ijkl" }),
        log("3", "user.create", "profiles", "gone"),
        log("4", "x.y", null, null),
      ],
    });
    const { rows } = await listAuditLogs(client, { page: 1 });

    expect(rows.map((row) => row.target)).toEqual(["삭제된 대상", "삭제된 대상", "삭제된 대상", "-"]);
    expect(rows[0].actorName).toBe("(알 수 없음)");
    expect(rows[1].actorName).toBe("(프로필 없음) abcdefgh");
  });

  it("조건과 페이지 범위를 질의에 건다", async () => {
    const { client, calls } = fakeClient({});
    await listAuditLogs(client, {
      from: "2026-11-01",
      to: "2026-11-30",
      actor: "admin-id",
      action: "payroll.close",
      page: 3,
    });
    const used = calls.filter((c) => c.table === "audit_logs").map((c) => [c.method, ...c.args]);
    expect(used).toEqual(
      expect.arrayContaining([
        ["gte", "created_at", "2026-11-01T00:00:00+09:00"],
        ["lt", "created_at", "2026-12-01T00:00:00+09:00"],
        ["eq", "actor_id", "admin-id"],
        ["eq", "action", "payroll.close"],
        ["order", "created_at", { ascending: false }],
        ["order", "id", { ascending: false }],
        ["range", 100, 149],
      ]),
    );
    // 기록이 없으면 대상 이름을 조회하지 않는다.
    expect(calls.every((c) => c.table === "audit_logs")).toBe(true);
  });

  it("행위자가 없는 기록만 거른다", async () => {
    const { client, calls } = fakeClient({});
    await listAuditLogs(client, { actor: "none", page: 1 });
    expect(calls).toContainEqual({ table: "audit_logs", method: "is", args: ["actor_id", null] });
  });

  it("마지막 페이지를 넘으면 빈 목록과 전체 건수", async () => {
    const { client } = fakeClient({}, (_, head) =>
      head
        ? { data: null, count: 60, error: null }
        : { data: null, count: null, error: { code: "PGRST103" } },
    );
    expect(await listAuditLogs(client, { page: 9 })).toEqual({
      rows: [],
      total: 60,
      page: 9,
      pageCount: 2,
    });
  });

  it.each(["audit_logs", "profiles"])("%s 조회에 실패하면 throw", async (failing) => {
    const { client } = fakeClient(
      { audit_logs: [log("1", "user.activate", "profiles", "staff-id")] },
      (table) => (table === failing ? { data: null, count: null, error: { code: "X" } } : undefined),
    );
    await expect(listAuditLogs(client, { page: 1 })).rejects.toThrow("감사 로그를 불러오지 못했습니다.");
  });
});

describe("listAuditActors", () => {
  it("직원 목록", async () => {
    const { client } = fakeClient({ profiles: [{ user_id: "u", name: "가", is_active: false }] });
    expect(await listAuditActors(client)).toEqual([{ userId: "u", name: "가", isActive: false }]);
  });
});
