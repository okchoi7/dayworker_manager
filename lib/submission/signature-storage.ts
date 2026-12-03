import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/types/database";

// 서명 이미지(비공개 버킷)의 저장 경로와 정리. 삭제에 실패해도 제출 결과는 바꾸지 않는다.

type Client = SupabaseClient<Database>;

export const SIGNATURE_BUCKET = "signatures";

export async function removeSignature(client: Client, path: string) {
  const { error } = await client.storage.from(SIGNATURE_BUCKET).remove([path]);
  if (error) console.error("쓰지 않는 서명 파일을 지우지 못했습니다.");
}

/** 응답만 잃고 저장은 됐을 수 있으므로, table 에 이 경로의 기록이 없다고 확인한 때만 지운다. */
export async function removeUnreferenced(
  client: Client,
  table: "consents" | "contracts",
  path: string,
) {
  const { data, error } = await client
    .from(table)
    .select("id")
    .eq("signature_path", path)
    .maybeSingle();
  if (!error && !data) await removeSignature(client, path);
}
