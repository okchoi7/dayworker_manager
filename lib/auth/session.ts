import "server-only";
import { cache } from "react";

import type { Role } from "@/lib/domain/roles";
import { createClient } from "@/lib/supabase/server";
import { isRoleChanged, resolveRole } from "./resolve-role";

export type StaffSession = {
  userId: string;
  email: string | null;
  /** JWT app_metadata.role. profiles.role과 다르거나 유효하지 않으면 null */
  role: Role | null;
  /** 로그인한 뒤 역할이 바뀌어 다시 로그인해야 함 */
  roleChanged: boolean;
  name: string | null;
  isActive: boolean;
};

/**
 * 현재 직원 세션(요청 단위 캐시). 비로그인이면 null.
 * 역할은 사용자가 수정할 수 없는 app_metadata.role에서 읽고 profiles.role과 대조한다.
 */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const appRole = (claims.app_metadata as { role?: unknown } | undefined)?.role;

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active, name, role")
    .eq("user_id", claims.sub)
    .maybeSingle();

  const row = profile as { is_active: boolean; name: string; role: string } | null;

  return {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    role: resolveRole(appRole, row?.role),
    roleChanged: isRoleChanged(appRole, row?.role),
    name: row?.name ?? null,
    isActive: row?.is_active === true,
  };
});
