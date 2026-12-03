import { describe, expect, it } from "vitest";

import {
  buildPayrollPreviews,
  hasOverlap,
  type PayrollShift,
  type StoredPayrollItem,
} from "./preview";

const WEEK = "2026-11-09";
const rates = {
  wageRates: [{ effective_from: "2026-01-01", hourly_wage: 10000 }],
  insuranceRates: [{ effective_from: "2026-01-01", rate: 0.009 }],
  holidays: new Set<string>(),
};

const shift = (over: Partial<PayrollShift> = {}): PayrollShift => ({
  id: "s1",
  workerId: "w1",
  updatedAt: "2026-11-10T10:00:00+00:00",
  status: "calculated",
  workDate: "2026-11-10",
  actualStart: "2026-11-10T09:00:00+09:00",
  actualEnd: "2026-11-10T18:00:00+09:00",
  breakMinutes: 60,
  ...over,
});

// 8시간 x 10,000원
const item = (over: Partial<StoredPayrollItem> = {}): StoredPayrollItem => ({
  id: "i1",
  updated_at: "2026-11-16T00:00:00+00:00",
  worker_id: "w1",
  day_hours: 8,
  night_hours: 0,
  overtime_hours: 0,
  holiday_hours: 0,
  base_pay: 80000,
  weekly_holiday_pay: 0,
  night_pay: 0,
  overtime_pay: 0,
  holiday_pay: 0,
  gross_pay: 80000,
  employment_insurance: 720,
  deduction: 0,
  net_pay: 79280,
  applied_wage: 10000,
  applied_ins_rate: 0.009,
  is_manually_edited: false,
  ...over,
});

const preview = (shifts: PayrollShift[], items: StoredPayrollItem[]) =>
  buildPayrollPreviews(WEEK, shifts, items, rates)[0];

describe("buildPayrollPreviews", () => {
  it("저장 항목이 없으면 not_calculated 이고 계산값을 보여 준다", () => {
    expect(preview([shift({ status: "hours_entered" })], [])).toMatchObject({
      state: "not_calculated",
      sourceChanged: false,
      stored: null,
      computed: { basePay: 80000, netPay: 79280 },
    });
  });

  it("저장값이 계산값과 같으면 current. 예수금은 비교하지 않는다", () => {
    expect(preview([shift()], [item({ deduction: 3000, net_pay: 76280 })])).toMatchObject({
      state: "current",
      sourceChanged: false,
    });
  });

  it("계산 뒤 근무시간이 다시 저장되면 값이 같아도 stale", () => {
    expect(preview([shift({ status: "hours_entered" })], [item()])).toMatchObject({
      state: "stale",
      sourceChanged: true,
    });
  });

  it.each([
    ["근무시간", { day_hours: 7 }, true],
    ["시급", { applied_wage: 9000 }, true],
    ["금액", { base_pay: 70000 }, false],
  ])("%s이 다르면 stale", (_, over, sourceChanged) => {
    expect(preview([shift()], [item(over)])).toMatchObject({ state: "stale", sourceChanged });
  });

  it("수기 수정 건은 금액이 달라도 manual 이고 근거 변경만 따로 알린다", () => {
    const edited = item({ is_manually_edited: true, base_pay: 90000 });
    expect(preview([shift()], [edited])).toMatchObject({ state: "manual", sourceChanged: false });
    expect(preview([shift({ status: "hours_entered" })], [edited])).toMatchObject({
      state: "manual",
      sourceChanged: true,
    });
  });

  it("적용할 시급이 없으면 계산값 대신 이유를 돌려준다", () => {
    const [row] = buildPayrollPreviews(WEEK, [shift()], [item()], { ...rates, wageRates: [] });
    expect(row).toMatchObject({ computed: null, state: "stale" });
    expect(row.error).toContain("시급");
  });

  it("근로자마다 한 줄로 합산한다", () => {
    const rows = buildPayrollPreviews(
      WEEK,
      [
        shift(),
        shift({
          id: "s2",
          workDate: "2026-11-11",
          actualStart: "2026-11-11T09:00:00+09:00",
          actualEnd: "2026-11-11T18:00:00+09:00",
        }),
        shift({ id: "s3", workerId: "w2" }),
      ],
      [],
      rates,
    );
    expect(rows.map((row) => [row.workerId, row.computed?.basePay])).toEqual([
      ["w1", 160000],
      ["w2", 80000],
    ]);
  });
});

describe("hasOverlap", () => {
  const range = (from: string, to: string) =>
    shift({ actualStart: `2026-11-${from}:00+09:00`, actualEnd: `2026-11-${to}:00+09:00` });

  it("끝과 시작이 맞닿으면 겹침이 아니다", () => {
    expect(hasOverlap([range("10T09:00", "10T12:00"), range("10T12:00", "10T18:00")])).toBe(false);
  });

  it("자정을 넘긴 근무가 다음 날 근무와 겹치면 겹침", () => {
    expect(hasOverlap([range("11T01:00", "11T05:00"), range("10T18:00", "11T02:00")])).toBe(true);
  });

  it("긴 근무 안에 든 근무도 찾는다", () => {
    expect(
      hasOverlap([
        range("10T09:00", "10T20:00"),
        range("10T10:00", "10T11:00"),
        range("10T19:00", "10T21:00"),
      ]),
    ).toBe(true);
  });
});
