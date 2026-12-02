// 역할-메뉴 매핑의 단일 출처 (U-01 임시 가정, PRD 3장).
// 확정 시 이 파일의 상수만 수정한다.

import type { ProgramId, Role } from "@/lib/domain/roles";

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
