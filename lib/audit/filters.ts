import { z } from "zod";

import { AUDIT_ACTIONS, type AuditAction } from "@/lib/domain/audit";

// 감사 로그 조회 조건 해석(순수 함수). 날짜는 한국 시간 기준이다.

export type AuditFilters = {
  /** YYYY-MM-DD (포함) */
  from?: string;
  /** YYYY-MM-DD (포함) */
  to?: string;
  /** 사용자 id. "none" 은 행위자가 비어 있는 기록 */
  actor?: string;
  action?: AuditAction;
  page: number;
};

export type ParsedAuditFilters =
  | { ok: true; filters: AuditFilters }
  | { ok: false; message: string };

// 폼은 고르지 않은 항목도 빈 문자열로 보낸다.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const schema = z.object({
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
  actor: optional(z.union([z.literal("none"), z.guid()])),
  action: optional(z.enum(AUDIT_ACTIONS)),
  page: optional(z.string().regex(/^[1-9]\d{0,5}$/).transform(Number)),
});

const MESSAGES: Record<string, string> = {
  from: "시작일 형식이 올바르지 않습니다.",
  to: "종료일 형식이 올바르지 않습니다.",
  actor: "사용자 조건이 올바르지 않습니다.",
  action: "행위 조건이 올바르지 않습니다.",
  page: "페이지 번호가 올바르지 않습니다.",
};

/** 잘못된 조건은 버리지 않고 거부한다. 버리면 거르지 않은 전체가 결과처럼 보인다. */
export function parseAuditFilters(
  params: Record<string, string | string[] | undefined>,
): ParsedAuditFilters {
  const result = schema.safeParse(params);
  if (!result.success) {
    return { ok: false, message: MESSAGES[String(result.error.issues[0].path[0])] };
  }
  const { page = 1, ...rest } = result.data;
  if (rest.from && rest.to && rest.from > rest.to) {
    return { ok: false, message: "시작일이 종료일보다 늦습니다." };
  }
  return { ok: true, filters: { ...rest, page } };
}

// 한국은 서머타임이 없어 +09:00 고정이다.
const seoulMidnight = (date: string) => `${date}T00:00:00+09:00`;

/** created_at 조건: gte 이상, lt 미만 */
export function createdAtRange({ from, to }: Pick<AuditFilters, "from" | "to">): {
  gte?: string;
  lt?: string;
} {
  let lt: string | undefined;
  if (to) {
    const next = new Date(`${to}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    lt = seoulMidnight(next.toISOString().slice(0, 10));
  }
  return { gte: from ? seoulMidnight(from) : undefined, lt };
}
