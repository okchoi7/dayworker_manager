import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { weekLabel, weekLabelParts } from "@/lib/payroll/week";
import { decryptWorkerAccounts } from "@/lib/security/decrypt";
import { maskAccount } from "@/lib/security/mask";
import { readAll } from "@/lib/supabase/read-all";
import type { Database } from "@/lib/types/database";

// 지급 정보 조회(F008). client 는 로그인한 finance/admin 의 클라이언트이며 RLS 가 적용된다.
// admin 은 RLS 로 마감 전 주차도 볼 수 있으므로 status='closed' 조건을 항상 직접 건다.
// 은행, 계좌, 예금주, 입금계좌표시내용은 마감 시점이 아니라 현재 값이다.

type Client = SupabaseClient<Database>;

const FAILED = "지급 정보를 불러오지 못했습니다.";

export type ClosedWeek = {
  weekStart: string;
  weekEnd: string;
  year: number;
  /** "11월 2주차" */
  label: string;
};

/** 마감된 주차 목록(최근 주차부터) */
export async function listClosedWeeks(client: Client): Promise<ClosedWeek[]> {
  const weeks = await readAll(
    (from, to) =>
      client
        .from("payroll_weeks")
        .select("week_start, week_end")
        .eq("status", "closed")
        .order("week_start", { ascending: false })
        .range(from, to),
    FAILED,
  );
  return weeks.map((week) => ({
    weekStart: week.week_start,
    weekEnd: week.week_end,
    year: weekLabelParts(week.week_start).year,
    label: weekLabel(week.week_start),
  }));
}

/** 마감 주차의 지급 자료(복호화 전). weekStart 의 마감 주차가 없으면 null. */
export async function loadPaymentSource(client: Client, weekStart: string) {
  const { data: week, error } = await client
    .from("payroll_weeks")
    .select("id, week_start, week_end, closed_at")
    .eq("week_start", weekStart)
    .eq("status", "closed")
    .maybeSingle();
  if (error) throw new Error(FAILED);
  if (!week) return null;

  const [items, setting] = await Promise.all([
    readAll(
      (from, to) =>
        client
          .from("payroll_items")
          .select(
            "worker_id, net_pay, day_hours, overtime_hours, gross_pay, employment_insurance, deduction, workers(name, account_holder, banks(name))",
          )
          .eq("payroll_week_id", week.id)
          .order("id")
          .range(from, to),
      FAILED,
    ),
    client.from("app_settings").select("value").eq("key", "payment_memo").maybeSingle(),
  ]);
  if (setting.error) throw new Error(FAILED);
  const memo = setting.data?.value;

  return { week, items, memo: typeof memo === "string" ? memo : "" };
}

/** 화면과 지급 파일의 행 순서: 이름, 같으면 근로자 id */
export function compareByName(
  a: { name: string; workerId: string },
  b: { name: string; workerId: string },
): number {
  return a.name.localeCompare(b.name, "ko") || a.workerId.localeCompare(b.workerId);
}

export type PaymentRow = {
  workerId: string;
  name: string;
  /** 등록된 은행이 없으면 null */
  bankName: string | null;
  /** 읽지 못하면 null */
  accountMasked: string | null;
  netPay: number;
  accountHolder: string;
};

export type PaymentWeekView = {
  weekStart: string;
  weekEnd: string;
  label: string;
  /** 마감 시각. 내려받을 때 화면을 본 뒤 다시 마감됐는지 확인한다. */
  closedAt: string;
  /** 입금계좌표시내용. 설정이 없으면 빈 문자열 */
  memo: string;
  rows: PaymentRow[];
  headcount: number;
  totalNetPay: number;
};

/**
 * 화면용 지급 목록. 마감 주차가 아니면 복호화와 감사 로그 없이 null.
 * 계좌번호 원문은 여기에서 마스킹하고 밖으로 내보내지 않는다.
 */
export async function getPaymentWeek(
  client: Client,
  weekStart: string,
  actorId: string,
): Promise<PaymentWeekView | null> {
  const source = await loadPaymentSource(client, weekStart);
  if (!source) return null;
  const { week, items, memo } = source;

  const accounts = await decryptWorkerAccounts({
    workerIds: items.map((item) => item.worker_id),
    actorId,
    reason: "payments.view",
    targetTable: "payroll_weeks",
    targetId: week.id,
  });

  const rows = items
    .map((item) => {
      const account = accounts.get(item.worker_id);
      return {
        workerId: item.worker_id,
        name: item.workers.name,
        bankName: item.workers.banks?.name ?? null,
        accountMasked: account ? maskAccount(account) : null,
        netPay: item.net_pay,
        accountHolder: item.workers.account_holder,
      };
    })
    .sort(compareByName);

  return {
    weekStart: week.week_start,
    weekEnd: week.week_end,
    label: weekLabel(week.week_start),
    // 마감 주차는 closed_at 이 항상 있다(DB 가드).
    closedAt: week.closed_at ?? "",
    memo,
    rows,
    headcount: rows.length,
    totalNetPay: rows.reduce((sum, row) => sum + row.netPay, 0),
  };
}
