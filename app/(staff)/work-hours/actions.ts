"use server";

import { refresh } from "next/cache";

import { invalidInput, requireActor } from "@/lib/auth/admin-action";
import { createClient } from "@/lib/supabase/server";
import { contractViewSchema } from "@/lib/validation/contract";
import { saveShiftHoursSchema } from "@/lib/validation/shift-hours";
import { viewSignedContract } from "@/lib/work-hours/contract";
import * as workHours from "@/lib/work-hours/service";

/** banquet/admin 확인 -> 입력 검증 -> 로그인 사용자 클라이언트(RLS)로 저장 -> 화면 갱신 */
export async function saveShiftHours(input: unknown) {
  const actor = await requireActor("admin", "banquet");
  if (!actor.ok) return actor;
  const parsed = saveShiftHoursSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const result = await workHours.saveShiftHours(await createClient(), parsed.data);
  // 충돌, 잠금, 상태 오류는 화면이 낡았다는 뜻이므로 함께 갱신한다.
  if (result.ok || ["CONFLICT", "LOCKED", "INVALID_STATE"].includes(result.error.code)) refresh();
  return result;
}

/** 서명 계약서 열람. 호출할 때마다 감사 로그가 남는다. */
export async function viewContract(input: unknown) {
  const actor = await requireActor("admin", "banquet");
  if (!actor.ok) return actor;
  const parsed = contractViewSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  return viewSignedContract(await createClient(), {
    shiftId: parsed.data.shiftId,
    actorId: actor.actorId,
  });
}
