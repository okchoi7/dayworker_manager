import "server-only";
import { z } from "zod";

import { fail } from "@/lib/actions/result";
import { getStaffSession } from "./session";

/**
 * admin 전용 Server Action의 공통 확인.
 * Server Action은 직접 호출될 수 있으므로 각 Action에서 세션과 admin 권한을 확인한다.
 */
export async function requireAdminActor() {
  const session = await getStaffSession();
  if (!session) return fail("UNAUTHENTICATED", "로그인이 필요합니다.");
  if (!session.isActive || session.role !== "admin") return fail("FORBIDDEN", "권한이 없습니다.");
  return { ok: true as const, actorId: session.userId };
}

export function invalidInput(error: z.ZodError) {
  return fail("VALIDATION", "입력값을 확인해 주세요.", z.flattenError(error).fieldErrors);
}
