import { describe, expect, it } from "vitest";

import { createdAtRange, parseAuditFilters } from "./filters";

const ACTOR = "00000000-0000-4000-8000-000000000001";

describe("parseAuditFilters", () => {
  it("조건이 없거나 빈 문자열이면 1페이지 전체", () => {
    const expected = { ok: true, filters: { page: 1 } };
    expect(parseAuditFilters({})).toEqual(expected);
    expect(parseAuditFilters({ from: "", to: "", actor: "", action: "", page: "" })).toEqual(
      expected,
    );
  });

  it("모든 조건을 해석한다", () => {
    const input = { from: "2026-11-01", to: "2026-11-01", actor: ACTOR, action: "payroll.close" };
    expect(parseAuditFilters({ ...input, page: "3" })).toEqual({
      ok: true,
      filters: { ...input, page: 3 },
    });
    expect(parseAuditFilters({ actor: "none" })).toMatchObject({ filters: { actor: "none" } });
  });

  it.each([
    [{ from: "2026-02-30" }],
    [{ to: "어제" }],
    [{ actor: "abc" }],
    [{ action: "drop.table" }],
    [{ action: ["payroll.close", "payroll.edit"] }],
    [{ page: "0" }],
    [{ page: "-1" }],
    [{ page: "1.5" }],
    [{ page: "99999999999" }],
    [{ from: "2026-11-02", to: "2026-11-01" }],
  ])("잘못된 조건 %j 는 거부한다", (params) => {
    const result = parseAuditFilters(params);
    expect(result.ok).toBe(false);
    expect(result).toHaveProperty("message", expect.any(String));
  });
});

describe("createdAtRange", () => {
  it("한국 시간 자정부터 종료일 다음 날 자정 전까지", () => {
    const range = createdAtRange({ from: "2026-12-31", to: "2026-12-31" });
    expect(range).toEqual({
      gte: "2026-12-31T00:00:00+09:00",
      lt: "2027-01-01T00:00:00+09:00",
    });
    // UTC 로는 전날 15시부터다.
    expect(new Date(range.gte!).toISOString()).toBe("2026-12-30T15:00:00.000Z");
  });

  it("한쪽만 지정할 수 있다", () => {
    expect(createdAtRange({})).toEqual({ gte: undefined, lt: undefined });
    expect(createdAtRange({ to: "2026-02-28" }).lt).toBe("2026-03-01T00:00:00+09:00");
  });
});
