import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  select: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mocks.createServiceClient }));

import { encryptPii } from "@/lib/security/crypto";
import type { Database } from "@/lib/types/database";
import { exportPaymentWeek } from "./export";
import { getPaymentWeek } from "./queries";

const ACCOUNT = "00123456789012";
const CLOSED_AT = "2026-11-20T01:00:00.123456+00:00";
const input = { weekStart: "2026-11-09", closedAt: CLOSED_AT };

/** service 클라이언트가 읽을 계좌 암호문. id -> account_enc */
let stored = new Map<string, string>();

beforeEach(() => {
  process.env.PII_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.RRN_HMAC_KEY = randomBytes(32).toString("base64");
  stored = new Map(["w1", "w2"].map((id) => [id, encryptPii(ACCOUNT, "account")]));
  mocks.insert.mockReset().mockResolvedValue({ error: null });
  mocks.select.mockReset().mockImplementation(async (ids: string[]) => ({
    data: ids.filter((id) => stored.has(id)).map((id) => ({ id, account_enc: stored.get(id) })),
    error: null,
  }));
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
  closed_at: CLOSED_AT,
};

const item = (id: string, name: string, netPay: number, bank: string | null = "국민은행") => ({
  worker_id: id,
  net_pay: netPay,
  day_hours: 8,
  overtime_hours: 2.5,
  gross_pay: netPay + 3000,
  employment_insurance: 1000,
  deduction: 2000,
  workers: { name, account_holder: name, banks: bank === null ? null : { name: bank } },
});

const items = [item("w2", "박두리", 70000), item("w1", "김하나", 50000)];

type Options = {
  items?: object[];
  memo?: string;
  /** 처음 읽을 때의 주차 */
  week?: object | null;
  /** 항목을 읽은 뒤 다시 확인할 때의 주차 */
  recheck?: { data: object | null; error: object | null };
};

function fakeClient(options: Options = {}) {
  const first = options.week === undefined ? week : options.week;
  let weekReads = 0;
  const from = (table: string) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      range: async (start: number, end: number) => ({
        data: (options.items ?? items).slice(start, end + 1),
        error: null,
      }),
      maybeSingle: async () => {
        if (table === "app_settings") {
          return { data: { value: options.memo ?? "호텔 일용직" }, error: null };
        }
        weekReads += 1;
        if (weekReads > 1 && options.recheck) return options.recheck;
        return { data: first, error: null };
      },
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient<Database>;
}

const run = (options?: Options) => exportPaymentWeek(fakeClient(options), input, "u1");
const actions = () => mocks.insert.mock.calls.map(([row]) => row.action);

async function readSheet(contentBase64: string) {
  const workbook = new ExcelJS.Workbook();
  const buffer = Buffer.from(contentBase64, "base64");
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  return workbook.worksheets[0];
}

describe("exportPaymentWeek", () => {
  it("화면과 같은 순서와 합계의 파일을 전체 계좌번호로 만든다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 서울은 이미 다음 날이다.
    vi.setSystemTime(new Date("2026-12-02T16:00:00Z"));
    const result = await run();
    vi.useRealTimers();
    if (!result.ok) throw new Error(result.error.message);

    expect(result.data.fileName).toBe("일용직지급_2026-11-2주차_20261203.xlsx");
    const sheet = await readSheet(result.data.contentBase64);
    expect(sheet.getRow(2).values).toEqual([
      undefined,
      "2026-11-09 ~ 2026-11-15",
      "국민은행",
      ACCOUNT,
      50000,
      "호텔 일용직",
      "김하나",
      "김하나",
      10.5,
      53000,
      1000,
      2000,
    ]);

    const view = await getPaymentWeek(fakeClient(), input.weekStart, "u1");
    expect([sheet.getCell("G2").value, sheet.getCell("G3").value]).toEqual(
      view!.rows.map((row) => row.name),
    );
    expect(sheet.getCell("A4").value).toBe(`합계 ${view!.headcount}명`);
    expect(sheet.getCell("D4").value).toBe(view!.totalNetPay);
  });

  it("복호화와 다운로드 로그를 1건씩 남기고 계좌 원문을 넣지 않는다", async () => {
    await run();

    expect(actions()).toEqual(["pii.decrypt", "excel.download"]);
    expect(mocks.insert.mock.calls[0][0]).toMatchObject({
      target_table: "payroll_weeks",
      target_id: "pw1",
      meta: { reason: "payments.export", worker_ids: ["w2", "w1"] },
    });
    expect(mocks.insert.mock.calls[1][0]).toMatchObject({
      actor_id: "u1",
      target_table: "payroll_weeks",
      target_id: "pw1",
      meta: { week_start: "2026-11-09", headcount: 2, total_net_pay: 120000 },
    });
    expect(JSON.stringify(mocks.insert.mock.calls)).not.toContain(ACCOUNT);
  });

  it.each<[string, Options, string]>([
    ["마감 주차가 없음", { week: null }, "INVALID_STATE"],
    ["화면을 본 뒤 다시 마감", { week: { ...week, closed_at: "2026-11-21T00:00:00+00:00" } }, "CONFLICT"],
    ["읽는 중 마감 취소", { recheck: { data: null, error: null } }, "CONFLICT"],
    [
      "읽는 중 draft 로 변경",
      { recheck: { data: { ...week, status: "draft" }, error: null } },
      "CONFLICT",
    ],
    [
      "읽는 중 재마감",
      { recheck: { data: { ...week, closed_at: "2026-11-21T00:00:00+00:00" }, error: null } },
      "CONFLICT",
    ],
    ["재확인 실패", { recheck: { data: null, error: { message: "x" } } }, "INTERNAL"],
    ["대상 없음", { items: [] }, "INVALID_STATE"],
    ["입금계좌표시내용 없음", { memo: "  " }, "INVALID_STATE"],
    ["은행 없음", { items: [item("w1", "김하나", 1000, null)] }, "INVALID_STATE"],
  ])("%s: 복호화와 로그 없이 거부", async (_, options, code) => {
    expect(await run(options)).toMatchObject({ ok: false, error: { code } });
    expect(mocks.createServiceClient).not.toHaveBeenCalled();
  });

  it.each([
    ["손상된 암호문", "v1:broken"],
    ["없는 근로자", null],
  ])("계좌를 읽지 못하면(%s) 인원 수만 알리고 다운로드로 기록하지 않는다", async (_, value) => {
    if (value) stored.set("w1", value);
    else stored.delete("w1");

    const result = await run();

    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_STATE" } });
    if (!result.ok) {
      expect(result.error.message).toContain("1명");
      expect(result.error.message).not.toContain("김하나");
    }
    expect(actions()).toEqual(["pii.decrypt"]);
  });

  it("복호화 로그를 남기지 못하면 계좌를 읽지 않는다", async () => {
    mocks.insert.mockResolvedValue({ error: { message: "x" } });
    expect(await run()).toMatchObject({ error: { code: "INTERNAL" } });
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("다운로드 로그를 남기지 못하면 파일을 내주지 않는다", async () => {
    mocks.insert
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: "x" } });
    const result = await run();
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(result).not.toHaveProperty("data");
  });

  it("계좌 조회에 실패하면 INTERNAL", async () => {
    mocks.select.mockResolvedValue({ data: null, error: { message: ACCOUNT } });
    const result = await run();
    expect(result).toMatchObject({ error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).not.toContain(ACCOUNT);
  });
});
