import "server-only";
import { redirect } from "next/navigation";

import type { Role } from "@/lib/domain/roles";
import { getStaffSession, type StaffSession } from "./session";

export type ActiveStaffSession = StaffSession & { role: Role };

/**
 * 페이지 접근 가드.
 * - 비로그인: /auth/login 으로 이동
 * - 비활성 계정, 프로필/역할 없음: 서버에서 세션 제거 후 /auth/login?error=inactive
 * - 역할 불일치: null 반환 (호출부에서 <Forbidden />을 렌더)
 * - 통과: 세션 반환
 */
export async function requireRole(
  ...roles: readonly Role[]
): Promise<ActiveStaffSession | null> {
  const session = await getStaffSession();
  if (!session) redirect("/auth/login");
  if (!session.isActive || !session.role) redirect("/auth/signout");
  if (!roles.includes(session.role)) return null;
  return session as ActiveStaffSession;
}
