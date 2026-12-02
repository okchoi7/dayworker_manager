import "server-only";
import { logAudit } from "@/lib/audit/log";
import { createServiceClient } from "@/lib/supabase/service";
import { decryptPiiUnsafe, type PiiPurpose } from "./crypto";

const COLUMN = { rrn: "rrn_enc", account: "account_enc" } as const;

/**
 * 근로자 개인정보 복호화의 유일한 진입점.
 * 감사 로그를 먼저 기록하고(실패하면 복호화하지 않음), 로그에는 대상 ID/필드/사유만 남긴다.
 */
export async function decryptWorkerField(params: {
  workerId: string;
  field: PiiPurpose;
  actorId: string;
  reason: string;
}): Promise<string> {
  const { workerId, field, actorId, reason } = params;
  await logAudit({
    actorId,
    action: "pii.decrypt",
    targetTable: "workers",
    targetId: workerId,
    meta: { field, reason },
  });

  const col = COLUMN[field];
  const { data, error } = await createServiceClient().from("workers").select(col).eq("id", workerId).single();
  if (error || !data) throw new Error("근로자 정보를 조회할 수 없습니다.");
  return decryptPiiUnsafe((data as Record<string, string>)[col], field);
}
