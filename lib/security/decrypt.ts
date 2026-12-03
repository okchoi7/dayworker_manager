import "server-only";
import { logAudit } from "@/lib/audit/log";
import { createServiceClient } from "@/lib/supabase/service";
import { decryptPiiUnsafe, type PiiPurpose } from "./crypto";

const COLUMN = { rrn: "rrn_enc", account: "account_enc" } as const;

/**
 * 근로자 개인정보 복호화의 진입점(이 파일의 함수만 사용한다).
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

// .in 조건이 URL 길이 제한을 넘지 않도록 나눠 읽는다.
const CHUNK_SIZE = 200;

/**
 * 여러 근로자의 계좌번호를 한 번에 복호화한다. 감사 로그는 호출 1회당 1건이며,
 * 기록에 실패하면 복호화하지 않는다. 읽거나 복호화하지 못한 근로자는 null 이다.
 * service role 은 RLS 를 우회하므로 workerIds 는 호출자 권한으로 조회한 것만 넘긴다.
 * 반환값은 원문이므로 화면에는 마스킹해서 내보낸다.
 */
export async function decryptWorkerAccounts(params: {
  workerIds: readonly string[];
  actorId: string;
  reason: string;
  targetTable: string;
  targetId: string;
}): Promise<Map<string, string | null>> {
  const { workerIds, actorId, reason, targetTable, targetId } = params;
  const accounts = new Map<string, string | null>(workerIds.map((id) => [id, null]));
  const ids = [...accounts.keys()];
  if (ids.length === 0) return accounts;

  await logAudit({
    actorId,
    action: "pii.decrypt",
    targetTable,
    targetId,
    meta: { field: "account", reason, worker_ids: ids },
  });

  const client = createServiceClient();
  for (let from = 0; from < ids.length; from += CHUNK_SIZE) {
    const { data, error } = await client
      .from("workers")
      .select("id, account_enc")
      .in("id", ids.slice(from, from + CHUNK_SIZE));
    if (error || !data) throw new Error("근로자 정보를 조회할 수 없습니다.");
    for (const row of data) {
      try {
        accounts.set(row.id, decryptPiiUnsafe(row.account_enc, "account"));
      } catch {
        // 한 건의 손상이 지급 목록 전체를 막지 않도록 null 로 둔다.
      }
    }
  }
  return accounts;
}
