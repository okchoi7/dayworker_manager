// 역할-메뉴 매핑의 단일 출처 (U-01 임시 가정, PRD 3장).
// 확정 시 이 파일의 상수만 수정한다.

import { PROGRAM_LABELS, type ProgramId, type Role } from "@/lib/domain/roles";

export type { Role } from "@/lib/domain/roles";

export type NavItem = {
  programId: ProgramId;
  label: string;
  href: string;
  roles: readonly Role[];
};

export const NAV_ITEMS: readonly NavItem[] = [
  { programId: "002", label: "행사 관리", href: "/events", roles: ["admin", "banquet"] },
  { programId: "003", label: "근무시간 입력", href: "/work-hours", roles: ["admin", "banquet"] },
  { programId: "004", label: "급여 계산", href: "/payroll", roles: ["admin", "hr"] },
  { programId: "005", label: "지급 정보 조회", href: "/payments", roles: ["admin", "finance"] },
  { programId: "006", label: "급여명세서 발송", href: "/statements", roles: ["admin", "hr", "finance"] },
  { programId: "000", label: "사용자 권한 관리", href: "/admin/users", roles: ["admin"] },
  { programId: "001", label: "코드 관리", href: "/admin/codes", roles: ["admin"] },
  { programId: "000", label: "감사 로그", href: "/admin/audit-logs", roles: ["admin"] },
];

export function getNavItemsForRole(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

/** 역할이 접근할 수 있는 프로그램 목록(NAV_ITEMS 기준, 프로그램 ID 순) */
export function getProgramsForRole(role: Role): { id: ProgramId; label: string }[] {
  const ids = new Set(getNavItemsForRole(role).map((item) => item.programId));
  return [...ids].sort().map((id) => ({ id, label: PROGRAM_LABELS[id] }));
}

/** 로그인 후 역할별 첫 화면 */
export const ROLE_HOME: Record<Role, string> = {
  banquet: "/events",
  hr: "/payroll",
  finance: "/payments",
  admin: "/admin/users",
};

/** NAV_ITEMS 기준으로 해당 역할이 경로(하위 경로 포함)에 접근할 수 있는지 판단한다. */
export function canAccess(role: Role, pathname: string): boolean {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return NAV_ITEMS.some(
    (item) =>
      item.roles.includes(role) &&
      (path === item.href || path.startsWith(`${item.href}/`)),
  );
}
