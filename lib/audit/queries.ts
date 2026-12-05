import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { actionLabel, codeTargetLabel, CODE_TABLE_LABELS, describeMeta } from "@/lib/audit/describe";
import { createdAtRange, type AuditFilters } from "@/lib/audit/filters";
import { weekLabel, weekLabelParts } from "@/lib/payroll/week";
import { readAll } from "@/lib/supabase/read-all";
import type { AuditLogRow, Database } from "@/lib/types/database";

// 감사 로그 조회(F014). client 는 로그인한 admin 의 클라이언트이며 RLS 가 적용된다.
// 근로자는 이름만 읽는다(연락처, 주민번호, 계좌는 조회하지 않는다). 조회 자체는 기록하지 않는다.

type Client = SupabaseClient<Database>;

export const AUDIT_PAGE_SIZE = 50;

const FAILED = "감사 로그를 불러오지 못했습니다.";
const UNKNOWN_ACTOR = "(알 수 없음)";
const MISSING_TARGET = "삭제된 대상";

export type AuditActor = { userId: string; name: string; isActive: boolean };

export type AuditLogItem = {
  id: string;
  createdAt: string;
  actorName: string;
  actionLabel: string;
  target: string;
  details: string[];
};

export type AuditLogPage = {
  rows: AuditLogItem[];
  total: number;
  page: number;
  pageCount: number;
};

/** 사용자 필터에 쓸 직원 목록(비활성 포함) */
export async function listAuditActors(client: Client): Promise<AuditActor[]> {
  const profiles = await readAll(
    (from, to) =>
      client
        .from("profiles")
        .select("user_id, name, is_active")
        .order("name")
        .order("user_id")
        .range(from, to),
    FAILED,
  );
  return profiles.map((p) => ({ userId: p.user_id, name: p.name, isActive: p.is_active }));
}

function filtered(client: Client, filters: AuditFilters, head: boolean) {
  const { gte, lt } = createdAtRange(filters);
  let query = client
    .from("audit_logs")
    .select("id, created_at, actor_id, action, target_table, target_id, meta", {
      count: "exact",
      head,
    });
  if (gte) query = query.gte("created_at", gte);
  if (lt) query = query.lt("created_at", lt);
  if (filters.actor === "none") query = query.is("actor_id", null);
  else if (filters.actor) query = query.eq("actor_id", filters.actor);
  if (filters.action) query = query.eq("action", filters.action);
  return query;
}

type LogRow = Pick<
  AuditLogRow,
  "id" | "created_at" | "actor_id" | "action" | "target_table" | "target_id" | "meta"
>;

/** 현재 페이지에서 id 로 찾을 행. id 가 없으면 조회하지 않는다. */
async function byId<T>(
  ids: readonly string[],
  load: (ids: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
  key: (row: T) => string,
): Promise<Map<string, T>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data, error } = await load(unique);
  if (error || !data) throw new Error(FAILED);
  return new Map(data.map((row) => [key(row), row]));
}

const weekTitle = (weekStart: string) =>
  `${weekLabelParts(weekStart).year}년 ${weekLabel(weekStart)}`;

async function toItems(client: Client, logs: readonly LogRow[]): Promise<AuditLogItem[]> {
  const targetIds = (table: string) =>
    logs.flatMap((log) => (log.target_table === table && log.target_id ? [log.target_id] : []));

  const [profiles, workers, events, items, contracts] = await Promise.all([
    byId(
      [...logs.flatMap((log) => (log.actor_id ? [log.actor_id] : [])), ...targetIds("profiles")],
      (ids) => client.from("profiles").select("user_id, name").in("user_id", ids),
      (row) => row.user_id,
    ),
    byId(
      targetIds("workers"),
      (ids) => client.from("workers").select("id, name").in("id", ids),
      (row) => row.id,
    ),
    byId(
      targetIds("events"),
      (ids) => client.from("events").select("id, name").in("id", ids),
      (row) => row.id,
    ),
    byId(
      targetIds("payroll_items"),
      (ids) =>
        client.from("payroll_items").select("id, payroll_week_id, workers(name)").in("id", ids),
      (row) => row.id,
    ),
    byId(
      targetIds("contracts"),
      (ids) => client.from("contracts").select("id, shift_id").in("id", ids),
      (row) => row.id,
    ),
  ]);
  const [weeks, shifts] = await Promise.all([
    byId(
      [...targetIds("payroll_weeks"), ...[...items.values()].map((item) => item.payroll_week_id)],
      (ids) => client.from("payroll_weeks").select("id, week_start").in("id", ids),
      (row) => row.id,
    ),
    byId(
      [...contracts.values()].map((contract) => contract.shift_id),
      (ids) => client.from("shifts").select("id, work_date, workers(name)").in("id", ids),
      (row) => row.id,
    ),
  ]);

  function targetOf(log: LogRow): string {
    const { target_table: table, target_id: id } = log;
    if (!table) return "-";
    // 코드 행은 삭제할 수 있으므로 현재 값을 찾지 않고 기록에 담긴 값으로 쓴다.
    if (Object.hasOwn(CODE_TABLE_LABELS, table)) return codeTargetLabel(table, log.meta);
    if (!id) return "-";
    switch (table) {
      case "profiles": {
        const profile = profiles.get(id);
        return profile ? `직원 ${profile.name}` : MISSING_TARGET;
      }
      case "workers": {
        const worker = workers.get(id);
        return worker ? `근로자 ${worker.name}` : MISSING_TARGET;
      }
      case "events": {
        const event = events.get(id);
        return event ? `행사 ${event.name}` : MISSING_TARGET;
      }
      case "payroll_weeks": {
        const week = weeks.get(id);
        return week ? `${weekTitle(week.week_start)} 급여` : MISSING_TARGET;
      }
      case "payroll_items": {
        const item = items.get(id);
        const week = item && weeks.get(item.payroll_week_id);
        return item?.workers && week
          ? `${item.workers.name} · ${weekTitle(week.week_start)} 급여`
          : MISSING_TARGET;
      }
      case "contracts": {
        const contract = contracts.get(id);
        const shift = contract && shifts.get(contract.shift_id);
        return shift?.workers
          ? `${shift.workers.name} · ${shift.work_date} 계약서`
          : MISSING_TARGET;
      }
      default:
        return table;
    }
  }

  return logs.map((log) => ({
    id: log.id,
    createdAt: log.created_at,
    // 계정을 삭제하면 actor_id 가 비워진다.
    actorName: log.actor_id
      ? (profiles.get(log.actor_id)?.name ?? `(프로필 없음) ${log.actor_id.slice(0, 8)}`)
      : UNKNOWN_ACTOR,
    actionLabel: actionLabel(log.action),
    target: targetOf(log),
    details: describeMeta(log.action, log.meta),
  }));
}

/** 최신순 한 페이지. 마지막 페이지를 넘으면 rows 가 비고 total 은 그대로다. */
export async function listAuditLogs(
  client: Client,
  filters: AuditFilters,
): Promise<AuditLogPage> {
  const from = (filters.page - 1) * AUDIT_PAGE_SIZE;
  let { data, count, error } = await filtered(client, filters, false)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + AUDIT_PAGE_SIZE - 1);

  // 시작 위치가 건수를 넘으면 PostgREST 는 오류로 답한다.
  if (error?.code === "PGRST103") {
    ({ count, error } = await filtered(client, filters, true));
    data = [];
  }
  if (error || !data || count === null) throw new Error(FAILED);

  return {
    rows: await toItems(client, data),
    total: count,
    page: filters.page,
    pageCount: Math.max(1, Math.ceil(count / AUDIT_PAGE_SIZE)),
  };
}
