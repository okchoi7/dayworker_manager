import "server-only";

import { createServiceClient } from "@/lib/supabase/service";

export type BankOption = { id: string; name: string };

/** 근로자 입력 화면의 은행 목록. 비로그인이라 service role 로 읽는다. 조회 실패는 throw. */
export async function listActiveBanks(): Promise<BankOption[]> {
  const { data, error } = await createServiceClient()
    .from("banks")
    .select("id, name")
    .eq("is_active", true)
    .order("code");
  if (error) throw new Error("은행 목록을 조회하지 못했습니다.");
  return data;
}
