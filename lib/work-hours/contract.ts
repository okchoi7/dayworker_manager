import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { logAudit } from "@/lib/audit/log";
import { hashContractBody } from "@/lib/submission/contract-body";
import { SIGNATURE_BUCKET } from "@/lib/submission/signature-storage";
import type { Database } from "@/lib/types/database";

// 직원의 서명 계약서 열람. client는 로그인한 banquet/admin의 클라이언트이며 RLS와 Storage 정책이 적용된다.
// 본문, 서명 주소는 로그에 남기지 않는다. 계획과 실근무가 달라도 계약서는 다시 만들지 않는다(U-08).

export const CONTRACT_SIGNATURE_URL_TTL_SECONDS = 60;

export type ContractView = {
  body: string;
  /** timestamptz 문자열 */
  signedAt: string;
  /** 서명 이미지의 만료되는 주소 */
  signatureUrl: string;
};

const LOAD_FAILED = "계약서를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

const loadFailed = (log: string) => {
  console.error(log);
  return fail("INTERNAL", LOAD_FAILED);
};

/** 감사 로그를 남기지 못하면 본문과 서명 주소를 내보내지 않는다. */
export async function viewSignedContract(
  client: SupabaseClient<Database>,
  { shiftId, actorId }: { shiftId: string; actorId: string },
): Promise<ActionResult<ContractView>> {
  const { data, error } = await client
    .from("contracts")
    .select("id, body_snapshot, body_hash, signature_path, signed_at")
    .eq("shift_id", shiftId)
    .maybeSingle();
  if (error) return loadFailed("계약서 조회 실패");
  if (!data) return fail("NOT_FOUND", "서명한 계약서가 없습니다.");

  if (hashContractBody(data.body_snapshot) !== data.body_hash) {
    console.error("저장한 계약서의 해시가 일치하지 않습니다:", data.id);
    return fail("INTERNAL", "저장된 계약서가 서명 당시와 다릅니다. 관리자에게 문의해 주세요.");
  }

  try {
    await logAudit({
      actorId,
      action: "contract.view",
      targetTable: "contracts",
      targetId: data.id,
      meta: { shiftId },
    });
  } catch {
    return loadFailed("계약서 열람 감사 로그 기록 실패");
  }

  const signed = await client.storage
    .from(SIGNATURE_BUCKET)
    .createSignedUrl(data.signature_path, CONTRACT_SIGNATURE_URL_TTL_SECONDS);
  if (signed.error) return loadFailed("서명 이미지 주소 발급 실패");

  return ok({
    body: data.body_snapshot,
    signedAt: data.signed_at,
    signatureUrl: signed.data.signedUrl,
  });
}
