import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { PayrollWeekStatus } from "@/lib/domain/status";
import { maskPhone } from "@/lib/security/mask";
import type { Database } from "@/lib/types/database";

import {
  buildPayrollPreviews,
  type PayrollPreview,
  type PayrollRates,
  type PayrollShift,
  type StoredPayrollItem,
} from "./preview";
import { weekLabel, weekRangeOf, type WeekRange } from "./week";

// 급여 계산 화면과 계산 실행이 함께 쓰는 조회. client는 로그인한 hr/admin의 클라이언트이며 RLS가 적용된다.
// hr 은 events 를 조회할 수 없으므로 행사 정보는 읽지 않는다.

type Client = SupabaseClient<Database>;

// API 응답 상한(기본 1000)에 잘려 일부만 계산하지 않도록 나눠 읽는다.
const PAGE_SIZE = 500;

const SHIFT_COLUMNS =
  "id, worker_id, work_date, status, actual_start, actual_end, break_minutes, updated_at, workers(name, phone)";
const ITEM_COLUMNS =
  "id, updated_at, worker_id, day_hours, night_hours, overtime_hours, holiday_hours, base_pay, weekly_holiday_pay, night_pay, overtime_pay, holiday_pay, gross_pay, employment_insurance, deduction, net_pay, applied_wage, applied_ins_rate, is_manually_edited";

async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error || !data) throw new Error("급여 계산 자료를 불러오지 못했습니다.");
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

export type MissingShift = {
  shiftId: string;
  workerId: string;
  workDate: string;
};

export type PayrollSource = {
  week: WeekRange;
  status: PayrollWeekStatus;
  /** 계산 대상(시간 입력됨, 급여 반영됨) */
  shifts: PayrollShift[];
  /** 서명은 했지만 근무시간이 없는 건 */
  missing: MissingShift[];
  /** worker_id -> 이름과 마스킹한 연락처 */
  workers: Map<string, { name: string; phone: string }>;
  items: StoredPayrollItem[];
  rates: PayrollRates;
};

/** date가 속한 주의 계산 자료. 하나라도 읽지 못하면 throw 한다. */
export async function loadPayrollSource(client: Client, date: string): Promise<PayrollSource> {
  const week = weekRangeOf(date);

  const [weekResult, shiftRows, wageRates, insuranceRates, holidayRows] = await Promise.all([
    client.from("payroll_weeks").select("id, status").eq("week_start", week.start).maybeSingle(),
    readAll((from, to) =>
      client
        .from("shifts")
        .select(SHIFT_COLUMNS)
        .neq("status", "pending")
        .gte("work_date", week.start)
        .lte("work_date", week.end)
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      client
        .from("wage_rates")
        .select("effective_from, hourly_wage")
        .lte("effective_from", week.end)
        .order("effective_from")
        .range(from, to),
    ),
    readAll((from, to) =>
      client
        .from("insurance_rates")
        .select("effective_from, rate")
        .lte("effective_from", week.end)
        .order("effective_from")
        .range(from, to),
    ),
    readAll((from, to) =>
      client
        .from("public_holidays")
        .select("holiday_date")
        .gte("holiday_date", week.start)
        .lte("holiday_date", week.end)
        .order("holiday_date")
        .range(from, to),
    ),
  ]);
  if (weekResult.error) throw new Error("급여 주차를 불러오지 못했습니다.");

  const payrollWeek = weekResult.data;
  const items = payrollWeek
    ? await readAll((from, to) =>
        client
          .from("payroll_items")
          .select(ITEM_COLUMNS)
          .eq("payroll_week_id", payrollWeek.id)
          .order("id")
          .range(from, to),
      )
    : [];

  const shifts: PayrollShift[] = [];
  const missing: MissingShift[] = [];
  const workers: PayrollSource["workers"] = new Map();
  for (const row of shiftRows) {
    workers.set(row.worker_id, { name: row.workers.name, phone: maskPhone(row.workers.phone) });
    if (row.status === "submitted") {
      missing.push({ shiftId: row.id, workerId: row.worker_id, workDate: row.work_date });
      continue;
    }
    // DB 가드가 시간 입력 이후 상태의 세 값을 보장한다.
    if (row.actual_start === null || row.actual_end === null || row.break_minutes === null) {
      throw new Error("근무시간이 비어 있는 근무 건이 있습니다.");
    }
    shifts.push({
      id: row.id,
      workerId: row.worker_id,
      workDate: row.work_date,
      status: row.status as PayrollShift["status"],
      actualStart: row.actual_start,
      actualEnd: row.actual_end,
      breakMinutes: row.break_minutes,
      updatedAt: row.updated_at,
    });
  }

  return {
    week,
    status: payrollWeek?.status ?? "none",
    shifts,
    missing,
    workers,
    items,
    rates: {
      wageRates,
      insuranceRates,
      holidays: new Set(holidayRows.map((row) => row.holiday_date)),
    },
  };
}

export type PayrollRow = PayrollPreview & { name: string; phone: string };

export type PayrollWeekView = {
  week: WeekRange;
  /** "11월 2주차" */
  label: string;
  status: PayrollWeekStatus;
  rows: PayrollRow[];
  missing: (MissingShift & { name: string; phone: string })[];
};

/** 급여 계산 화면용. date는 호출부에서 검증한 YYYY-MM-DD. */
export async function getPayrollWeek(client: Client, date: string): Promise<PayrollWeekView> {
  const source = await loadPayrollSource(client, date);
  const named = <T extends { workerId: string }>(row: T) => ({
    ...row,
    ...source.workers.get(row.workerId)!,
  });

  return {
    week: source.week,
    label: weekLabel(source.week.start),
    status: source.status,
    rows: buildPayrollPreviews(source.week.start, source.shifts, source.items, source.rates)
      .map(named)
      .sort((a, b) => a.name.localeCompare(b.name, "ko") || a.workerId.localeCompare(b.workerId)),
    missing: source.missing
      .map(named)
      .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.name.localeCompare(b.name, "ko")),
  };
}
