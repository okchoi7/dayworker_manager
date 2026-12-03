import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  select: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mocks.createServiceClient }));

import { encryptPii } from "@/lib/security/crypto";
import type { Database } from "@/lib/types/database";
import { getPaymentWeek, listClosedWeeks } from "./queries";

const ACCOUNT = "110234567890";

/** service 클라이언트가 읽을 계좌 암호문. id -> account_enc */
let stored = new Map<string, string>();
/** service 클라이언트의 .in 호출별 id 수 */
let chunks: number[] = [];

beforeEach(() => {
  process.env.PII_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.RRN_HMAC_KEY = randomBytes(32).toString("base64");
  stored = new Map();
  chunks = [];
  mocks.insert.mockReset().mockResolvedValue({ error: null });
  mocks.select.mockReset().mockImplementation(async (ids: string[]) => {
    chunks.push(ids.length);
    const data = ids
      .filter((id) => stored.has(id))
      .map((id) => ({ id, account_enc: stored.get(id) }));
    return { data, error: null };
  });
  mocks.createServiceClient.mockReset().mockImplementation(() => ({
    from: (table: string) =>
      table === "audit_logs"
        ? { insert: mocks.insert }
        : { select: () => ({ in: (_: string, ids: string[]) => mocks.select(ids) }) },
  }));
});

const week = {
  id: "pw1",
  week_start: "2026-11-09",
  week_end: "2026-11-15",
  status: "closed",
  closed_at: "2026-11-20T01:00:00.123456+00:00",
};

const item = (id: string, name: string, netPay: number, bank: string | null = "국민은행") => ({
  worker_id: id,
  net_pay: netPay,
  workers: { name, account_holder: name, banks: bank === null ? null : { name: bank } },
});

/** eq 조건을 실제로 적용하는 가짜 조회. 컬럼이 없는 행은 조건을 통과한다. */
function fakeClient(tables: Record<string, object[]>, failing?: string) {
  const from = (table: string) => {
    let rows = (tables[table] ?? []) as Record<string, unknown>[];
    const error = table === failing ? { message: "x" } : null;
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        rows = rows.filter((row) => !(column in row) || row[column] === value);
        return builder;
      },
      order: () => builder,
      range: async (start: number, end: number) => ({
        data: error ? null : rows.slice(start, end + 1),
        error,
      }),
      maybeSingle: async () => ({ data: error ? null : (rows[0] ?? null), error }),
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient<Database>;
}

const tables = (items: object[]) => ({
  payroll_weeks: [week],
  payroll_items: items,
  app_settings: [{ key: "payment_memo", value: "호텔 일용직" }],
});

describe("listClosedWeeks", () => {
  it("마감 주차만 라벨과 연도를 붙여 돌려준다", async () => {
    const client = fakeClient({
      payroll_weeks: [week, { ...week, id: "pw2", week_start: "2026-11-16", status: "draft" }],
    });
    expect(await listClosedWeeks(client)).toEqual([
      { weekStart: "2026-11-09", weekEnd: "2026-11-15", year: 2026, label: "11월 2주차" },
    ]);
  });

  it("조회에 실패하면 throw", async () => {
    await expect(listClosedWeeks(fakeClient({}, "payroll_weeks"))).rejects.toThrow();
  });
});

describe("getPaymentWeek", () => {
  it.each([
    ["마감 전", { ...week, status: "draft" }, "2026-11-09"],
    ["없는", week, "2026-11-02"],
  ])("%s 주차는 null 이고 감사 로그와 복호화가 없다", async (_, row, weekStart) => {
    const client = fakeClient({ ...tables([item("w1", "김하나", 1000)]), payroll_weeks: [row] });
    expect(await getPaymentWeek(client, weekStart, "u1")).toBeNull();
    expect(mocks.createServiceClient).not.toHaveBeenCalled();
  });

  it("마스킹한 계좌, 이름순 목록, 합계를 돌려주고 감사 로그는 1건이다", async () => {
    stored.set("w1", encryptPii(ACCOUNT, "account"));
    stored.set("w2", encryptPii("0012-34-567890", "account"));
    const client = fakeClient(
      tables([item("w2", "박두리", 70000, null), item("w1", "김하나", 50000)]),
    );

    const view = await getPaymentWeek(client, "2026-11-09", "u1");

    expect(view).toEqual({
      weekStart: "2026-11-09",
      weekEnd: "2026-11-15",
      label: "11월 2주차",
      closedAt: "2026-11-20T01:00:00.123456+00:00",
      memo: "호텔 일용직",
      headcount: 2,
      totalNetPay: 120000,
      rows: [
        {
          workerId: "w1",
          name: "김하나",
          bankName: "국민은행",
          accountMasked: "********7890",
          netPay: 50000,
          accountHolder: "김하나",
        },
        {
          workerId: "w2",
          name: "박두리",
          bankName: null,
          accountMasked: "****-**-**7890",
          netPay: 70000,
          accountHolder: "박두리",
        },
      ],
    });
    expect(mocks.insert).toHaveBeenCalledOnce();
    expect(mocks.insert.mock.calls[0][0]).toMatchObject({
      actor_id: "u1",
      action: "pii.decrypt",
      target_table: "payroll_weeks",
      target_id: "pw1",
      meta: { field: "account", reason: "payments.view", worker_ids: ["w2", "w1"] },
    });
    expect(JSON.stringify([view, mocks.insert.mock.calls])).not.toContain(ACCOUNT);
  });

  it("감사 로그 기록에 실패하면 계좌를 읽지 않는다", async () => {
    mocks.insert.mockResolvedValue({ error: { message: "x" } });
    const client = fakeClient(tables([item("w1", "김하나", 1000)]));
    await expect(getPaymentWeek(client, "2026-11-09", "u1")).rejects.toThrow();
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("복호화하지 못한 행은 계좌만 비우고 합계를 유지한다", async () => {
    stored.set("w1", "v1:broken");
    const client = fakeClient(tables([item("w1", "김하나", 1000), item("w2", "박두리", 2000)]));
    const view = await getPaymentWeek(client, "2026-11-09", "u1");
    expect(view?.rows.map((row) => row.accountMasked)).toEqual([null, null]);
    expect(view?.totalNetPay).toBe(3000);
  });

  it("지급 대상이 없으면 빈 목록이고 감사 로그를 남기지 않는다", async () => {
    const view = await getPaymentWeek(fakeClient(tables([])), "2026-11-09", "u1");
    expect(view).toMatchObject({ rows: [], headcount: 0, totalNetPay: 0 });
    expect(mocks.createServiceClient).not.toHaveBeenCalled();
  });

  it("응답 상한보다 많은 항목도 모두 읽고 계좌는 나눠 조회한다", async () => {
    const enc = encryptPii(ACCOUNT, "account");
    const items = Array.from({ length: 1201 }, (_, n) => {
      stored.set(`w${n}`, enc);
      return item(`w${n}`, `근로자${n}`, 10);
    });
    const view = await getPaymentWeek(fakeClient(tables(items)), "2026-11-09", "u1");
    expect(view).toMatchObject({ headcount: 1201, totalNetPay: 12010 });
    expect(view?.rows.every((row) => row.accountMasked === "********7890")).toBe(true);
    expect(chunks).toEqual([200, 200, 200, 200, 200, 200, 1]);
    expect(mocks.insert).toHaveBeenCalledOnce();
  });

  it.each(["payroll_weeks", "payroll_items", "app_settings"])(
    "%s 조회에 실패하면 throw",
    async (table) => {
      const client = fakeClient(tables([item("w1", "김하나", 1000)]), table);
      await expect(getPaymentWeek(client, "2026-11-09", "u1")).rejects.toThrow();
      expect(mocks.insert).not.toHaveBeenCalled();
    },
  );

  it("계좌 조회에 실패하면 throw", async () => {
    mocks.select.mockResolvedValue({ data: null, error: { message: "x" } });
    const client = fakeClient(tables([item("w1", "김하나", 1000)]));
    await expect(getPaymentWeek(client, "2026-11-09", "u1")).rejects.toThrow();
  });
});
