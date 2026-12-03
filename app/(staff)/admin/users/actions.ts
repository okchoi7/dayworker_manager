"use server";

import { refresh } from "next/cache";

import type { ActionResult } from "@/lib/actions/result";
import { invalidInput, requireAdminActor } from "@/lib/auth/admin-action";
import { createServiceClient } from "@/lib/supabase/service";
import { createUser, updateUser } from "@/lib/users/service";
import { createUserSchema, updateUserSchema } from "@/lib/validation/user";

export async function createStaffUser(input: unknown): Promise<ActionResult<{ userId: string }>> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor;
  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const result = await createUser(createServiceClient(), actor.actorId, parsed.data);
  if (result.ok) refresh();
  return result;
}

export async function updateStaffUser(input: unknown): Promise<ActionResult> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor;
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const result = await updateUser(createServiceClient(), actor.actorId, parsed.data);
  // 동기화 실패(INTERNAL)는 DB가 이미 바뀐 상태이므로 실패해도 목록을 갱신한다.
  refresh();
  return result;
}
