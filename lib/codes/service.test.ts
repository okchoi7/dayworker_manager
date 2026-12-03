import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/types/database";
import {
  createInsuranceRate,
  createWageRate,
  deleteRate,
  percentToRate,
  updateBank,
  updatePaymentMemo,
} from "./service";

const wage = { effectiveFrom: "2027-01-01", hourlyWage: 11000 };
const ID = "00000000-0000-4000-8000-000000000000";

/** insert와 update/delete(...).eq().select() 체인을 흉내 낸다. */
function fakeClient(result: { data?: unknown[] | null; error: unknown }) {
  const insert = vi.fn().mockResolvedValue(result);
  const select = vi.fn().mockResolvedValue(result);
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const remove = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ insert, update, delete: remove }));
  return { client: { from } as unknown as SupabaseClient<Database>, from, insert, update, eq };
}

describe("percentToRate", () => {
  it.each([
    [0.9, 0.009],
    [0, 0],
    [100, 1],
    [1.15, 0.0115],
    [0.001, 0.00001],
  ])("%d%% -> %d", (percent, rate) => {
    expect(percentToRate(percent)).toBe(rate);
  });
});

describe("저장값", () => {
  it("요율은 비율로 저장한다", async () => {
    const { client, from, insert } = fakeClient({ error: null });
    expect(await createInsuranceRate(client, { effectiveFrom: "2027-01-01", ratePercent: 0.9 })).toMatchObject({
      ok: true,
    });
    expect(from).toHaveBeenCalledWith("insurance_rates");
    expect(insert).toHaveBeenCalledWith({ effective_from: "2027-01-01", rate: 0.009, created_by: null });
  });

  it("설정값은 key로 수정한다", async () => {
    const { client, update, eq } = fakeClient({ data: [{ id: ID }], error: null });
    expect(await updatePaymentMemo(client, { memo: "호텔 일용직" })).toMatchObject({ ok: true });
    expect(update).toHaveBeenCalledWith({ value: "호텔 일용직" });
    expect(eq).toHaveBeenCalledWith("key", "payment_memo");
  });
});

describe("DB 오류 변환", () => {
  it.each([
    [{ message: "RATE_IN_CLOSED_PERIOD" }, "LOCKED"],
    [{ message: "PAYROLL_WEEK_CLOSED" }, "LOCKED"],
    [{ message: "RATE_BEFORE_BASE" }, "CONFLICT"],
    [{ message: "BASE_RATE_REQUIRED" }, "CONFLICT"],
    [{ message: "BANK_CODE_IMMUTABLE" }, "CONFLICT"],
    [{ message: "duplicate key", code: "23505" }, "CONFLICT"],
    [{ message: "rls", code: "42501" }, "FORBIDDEN"],
    [{ message: "db detail", code: "XX000" }, "INTERNAL"],
  ])("%j -> %s", async (error, code) => {
    const { client } = fakeClient({ error });
    const result = await createWageRate(client, wage);
    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(JSON.stringify(result)).not.toContain(error.message);
  });

  it("중복 적용일은 필드 오류를 담는다", async () => {
    const { client } = fakeClient({ error: { message: "duplicate key", code: "23505" } });
    const result = await createWageRate(client, wage);
    if (result.ok) throw new Error("실패해야 합니다");
    expect(result.error.fieldErrors?.effectiveFrom).toHaveLength(1);
  });

  it("영향 행이 없으면 NOT_FOUND", async () => {
    const { client, from } = fakeClient({ data: [], error: null });
    expect(await deleteRate(client, { kind: "wage", id: ID })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(from).toHaveBeenCalledWith("wage_rates");
    expect(await updateBank(client, { id: ID, name: "x", isActive: false })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("삭제 오류도 변환한다", async () => {
    const { client, from } = fakeClient({ data: null, error: { message: "BASE_RATE_REQUIRED" } });
    expect(await deleteRate(client, { kind: "insurance", id: ID })).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    expect(from).toHaveBeenCalledWith("insurance_rates");
  });
});
