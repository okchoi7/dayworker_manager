// 역할과 프로그램 ID 정의 (PRD 3장, 14장)

export const ROLES = ["admin", "banquet", "hr", "finance"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "관리자",
  banquet: "연회 담당자",
  hr: "인사 담당자",
  finance: "재경 담당자",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** 프로그램 ID: 000=사용자 권한 관리, 001=코드 관리, 002=행사 관리/근로자 입력, 003=근무시간 입력, 004=급여 계산, 005=지급 정보 조회, 006=급여명세서 발송 */
export const PROGRAM_IDS = ["000", "001", "002", "003", "004", "005", "006"] as const;
export type ProgramId = (typeof PROGRAM_IDS)[number];

export const PROGRAM_LABELS: Record<ProgramId, string> = {
  "000": "사용자 권한 관리",
  "001": "코드 관리",
  "002": "행사 관리",
  "003": "근무시간 입력",
  "004": "급여 계산",
  "005": "지급 정보 조회",
  "006": "급여명세서 발송",
};
