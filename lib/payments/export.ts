import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { type ActionResult, fail, ok } from "@/lib/actions/result";
import { logAudit } from "@/lib/audit/log";
import { todayInSeoul } from "@/lib/codes/rates";
import { buildPaymentWorkbook, paymentFileName } from "@/lib/payments/excel";
import { compareByName, loadPaymentSource } from "@/lib/payments/queries";
import { decryptWorkerAccounts } from "@/lib/security/decrypt";
import type { Database } from "@/lib/types/database";
import type { PaymentExport } from "@/lib/validation/payment";

// 지급 파일 내보내기(F008). 일부가 빠지거나 낡은 파일로 이체하지 않도록,
// 자료가 완전하지 않으면 파일을 만들지 않는다. 오류 메시지에 이름과 계좌번호를 넣지 않는다.

type Client = SupabaseClient<Database>;

export type PaymentFile = { fileName: string; contentBase64: string };

const FAILED = "지급 파일을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.";
const CHANGED = "조회한 뒤 마감 상태가 바뀌었습니다. 다시 조회해 주세요.";

/** client 는 로그인한 finance/admin 의 클라이언트(RLS). 권한 확인은 호출부에서 한다. */
export async function exportPaymentWeek(
  client: Client,
  input: PaymentExport,
  actorId: string,
): Promise<ActionResult<PaymentFile>> {
  try {
    return await build(client, input, actorId);
  } catch {
    // 예외 내용에는 원문이 섞일 수 있어 전달하거나 출력하지 않는다.
    return fail("INTERNAL", FAILED);
  }
}

async function build(
  client: Client,
  { weekStart, closedAt }: PaymentExport,
  actorId: string,
): Promise<ActionResult<PaymentFile>> {
  const source = await loadPaymentSource(client, weekStart);
  if (!source) return fail("INVALID_STATE", "마감된 주차가 아닙니다.");
  const { week, items, memo } = source;
  if (week.closed_at !== closedAt) return fail("CONFLICT", CHANGED);

  // 항목을 나눠 읽는 동안 마감이 취소되면 섞인 값이 담길 수 있어 다시 확인한다.
  const current = await client
    .from("payroll_weeks")
    .select("status, closed_at")
    .eq("id", week.id)
    .maybeSingle();
  if (current.error) return fail("INTERNAL", FAILED);
  if (current.data?.status !== "closed" || current.data.closed_at !== closedAt) {
    return fail("CONFLICT", CHANGED);
  }

  if (items.length === 0) return fail("INVALID_STATE", "지급 대상이 없습니다.");
  if (!memo.trim()) {
    return fail("INVALID_STATE", "입금계좌표시내용이 설정되어 있지 않습니다.");
  }
  const noBank = items.filter((item) => !item.workers.banks).length;
  if (noBank > 0) {
    return fail("INVALID_STATE", `은행이 등록되지 않은 근로자가 ${noBank}명 있습니다.`);
  }

  const accounts = await decryptWorkerAccounts({
    workerIds: items.map((item) => item.worker_id),
    actorId,
    reason: "payments.export",
    targetTable: "payroll_weeks",
    targetId: week.id,
  });
  const unreadable = items.filter((item) => !accounts.get(item.worker_id)).length;
  if (unreadable > 0) {
    return fail("INVALID_STATE", `계좌번호를 확인할 수 없는 근로자가 ${unreadable}명 있습니다.`);
  }

  const sortKey = (item: (typeof items)[number]) => ({
    name: item.workers.name,
    workerId: item.worker_id,
  });
  const rows = [...items]
    .sort((a, b) => compareByName(sortKey(a), sortKey(b)))
    .map((item) => ({
      bankName: item.workers.banks!.name,
      account: accounts.get(item.worker_id)!,
      netPay: item.net_pay,
      memo,
      accountHolder: item.workers.account_holder,
      name: item.workers.name,
      // 총 근로시간 = 기본급 대상 시간 + 연장 시간
      totalHours: Math.round((item.day_hours + item.overtime_hours) * 100) / 100,
      grossPay: item.gross_pay,
      employmentInsurance: item.employment_insurance,
      deduction: item.deduction,
    }));

  const content = await buildPaymentWorkbook({
    weekStart: week.week_start,
    weekEnd: week.week_end,
    rows,
  });

  // 기록하지 못하면 파일을 내주지 않는다. 마감 취소 경고(getReopenWarnings)가 이 기록을 센다.
  await logAudit({
    actorId,
    action: "excel.download",
    targetTable: "payroll_weeks",
    targetId: week.id,
    meta: {
      week_start: week.week_start,
      headcount: rows.length,
      total_net_pay: rows.reduce((sum, row) => sum + row.netPay, 0),
    },
  });

  return ok({
    fileName: paymentFileName(week.week_start, todayInSeoul()),
    contentBase64: content.toString("base64"),
  });
}
