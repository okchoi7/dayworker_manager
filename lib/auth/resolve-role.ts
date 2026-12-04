import { isRole, type Role } from "@/lib/domain/roles";

/**
 * JWT app_metadata.role과 profiles.role이 일치할 때만 역할을 인정한다.
 * DB의 has_role()과 같은 규칙이며, 역할 변경 전에 발급된 토큰을 차단한다.
 */
export function resolveRole(jwtRole: unknown, profileRole: unknown): Role | null {
  return isRole(jwtRole) && jwtRole === profileRole ? jwtRole : null;
}

/** 로그인한 뒤 역할이 바뀌어 토큰의 역할이 프로필과 다른 경우. 안내 문구를 구분할 때 쓴다. */
export function isRoleChanged(jwtRole: unknown, profileRole: unknown): boolean {
  return isRole(jwtRole) && isRole(profileRole) && jwtRole !== profileRole;
}
