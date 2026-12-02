import "server-only";
import type { AuditAction } from "@/lib/domain/audit";
import type { Json } from "@/lib/types/database";
import { createServiceClient } from "@/lib/supabase/service";

// 개인정보 원문이 meta에 섞이는 것을 막는다.
const FORBIDDEN_META_KEYS = /rrn|ssn|resident|account|phone|tel|password|secret|token|plain|주민|계좌|연락처/i;

export function assertSafeMeta(meta: unknown, path = "meta"): void {
  if (Array.isArray(meta)) {
    meta.forEach((v, i) => assertSafeMeta(v, `${path}[${i}]`));
  } else if (meta && typeof meta === "object") {
    for (const [k, v] of Object.entries(meta)) {
      if (FORBIDDEN_META_KEYS.test(k)) throw new Error(`감사 로그 meta에 허용되지 않는 키: ${path}.${k}`);
      assertSafeMeta(v, `${path}.${k}`);
    }
  }
}

export type AuditEntry = {
  actorId: string | null;
  action: AuditAction;
  targetTable?: string;
  targetId?: string;
  meta?: Record<string, Json>;
};

/** 감사 로그 기록(service role). 실패 시 throw 하므로 호출자가 fail-closed 여부를 결정한다. */
export async function logAudit(entry: AuditEntry): Promise<void> {
  const meta = entry.meta ?? {};
  assertSafeMeta(meta);
  const { error } = await createServiceClient()
    .from("audit_logs")
    .insert({
      actor_id: entry.actorId,
      action: entry.action,
      target_table: entry.targetTable ?? null,
      target_id: entry.targetId ?? null,
      meta,
    });
  if (error) throw new Error("감사 로그 기록에 실패했습니다.");
}
