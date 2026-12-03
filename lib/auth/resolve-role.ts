import { isRole, type Role } from "@/lib/domain/roles";

/**
 * JWT app_metadata.role과 profiles.role이 일치할 때만 역할을 인정한다.
 * DB의 has_role()과 같은 규칙이며, 역할 변경 전에 발급된 토큰을 차단한다.
 */
export function resolveRole(jwtRole: unknown, profileRole: unknown): Role | null {
  return isRole(jwtRole) && jwtRole === profileRole ? jwtRole : null;
}
