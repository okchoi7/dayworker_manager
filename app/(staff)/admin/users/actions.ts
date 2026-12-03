"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { fail, type ActionResult } from "@/lib/actions/result";
import { getStaffSession } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/supabase/service";
import { createUser, updateUser } from "@/lib/users/service";
import { createUserSchema, updateUserSchema } from "@/lib/validation/user";

// Server Action은 직접 호출될 수 있으므로 각 Action에서 세션과 admin 권한을 확인한다.
async function requireAdminActor() {
  const session = await getStaffSession();
  if (!session) return fail("UNAUTHENTICATED", "로그인이 필요합니다.");
  if (!session.isActive || session.role !== "admin") return fail("FORBIDDEN", "권한이 없습니다.");
  return { ok: true as const, actorId: session.userId };
}

function invalid(error: z.ZodError) {
  return fail("VALIDATION", "입력값을 확인해 주세요.", z.flattenError(error).fieldErrors);
}

export async function createStaffUser(input: unknown): Promise<ActionResult<{ userId: string }>> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor;
  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const result = await createUser(createServiceClient(), actor.actorId, parsed.data);
  if (result.ok) refresh();
  return result;
}

export async function updateStaffUser(input: unknown): Promise<ActionResult> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor;
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const result = await updateUser(createServiceClient(), actor.actorId, parsed.data);
  // 동기화 실패(INTERNAL)는 DB가 이미 바뀐 상태이므로 실패해도 목록을 갱신한다.
  refresh();
  return result;
}
