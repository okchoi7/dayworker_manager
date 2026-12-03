"use server";

import { refresh } from "next/cache";

import { invalidInput, requireActor } from "@/lib/auth/admin-action";
import { exportPaymentWeek } from "@/lib/payments/export";
import { createClient } from "@/lib/supabase/server";
import { paymentExportSchema } from "@/lib/validation/payment";

/** finance/admin 확인 -> 입력 검증 -> 지급 파일 생성. 계좌 복호화와 다운로드가 감사 로그에 남는다. */
export async function downloadPaymentExcel(input: unknown) {
  const actor = await requireActor("admin", "finance");
  if (!actor.ok) return actor;
  const parsed = paymentExportSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const result = await exportPaymentWeek(await createClient(), parsed.data, actor.actorId);
  // 화면이 낡았을 때만 다시 읽는다. 성공 때 갱신하면 조회 로그가 한 번 더 남는다.
  if (!result.ok && ["CONFLICT", "INVALID_STATE"].includes(result.error.code)) refresh();
  return result;
}
