import "server-only";

import { createServiceClient } from "@/lib/supabase/service";

import { PENDING_TTL_SECONDS, PURGE_BATCH_SIZE } from "./constants";

const FAILED = "만료된 제출 건을 정리하지 못했습니다.";

/**
 * 서명을 마치지 않고 보관 시간이 지난 근무 건을 폐기하고 삭제한 건수를 돌려준다.
 * 서명 이미지를 먼저 지우고, 실패하면 DB 를 남겨 다음 기회에 다시 시도한다.
 */
export async function purgeExpiredPending(now: Date = new Date()): Promise<number> {
  const client = createServiceClient();
  const cutoff = new Date(now.getTime() - PENDING_TTL_SECONDS * 1000).toISOString();

  const shifts = await client
    .from("shifts")
    .select("id")
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: false })
    .limit(PURGE_BATCH_SIZE);
  if (shifts.error) throw new Error(FAILED);
  if (shifts.data.length === 0) return 0;

  // purge_pending_shifts 가 건너뛰는 건(계약서 있음)은 서명 이미지도 지우지 않는다.
  const contracts = await client
    .from("contracts")
    .select("shift_id")
    .in("shift_id", shifts.data.map((s) => s.id));
  if (contracts.error) throw new Error(FAILED);

  const signed = new Set(contracts.data.map((c) => c.shift_id));
  const ids = shifts.data.map((s) => s.id).filter((id) => !signed.has(id));
  if (ids.length === 0) return 0;

  const consents = await client.from("consents").select("signature_path").in("shift_id", ids);
  if (consents.error) throw new Error(FAILED);

  if (consents.data.length > 0) {
    const removed = await client.storage
      .from("signatures")
      .remove(consents.data.map((c) => c.signature_path));
    if (removed.error) throw new Error(FAILED);
  }

  const purged = await client.rpc("purge_pending_shifts", { p_shift_ids: ids, p_cutoff: cutoff });
  if (purged.error) throw new Error(FAILED);
  return purged.data;
}
