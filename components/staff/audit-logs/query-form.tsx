import Form from "next/form";
import Link from "next/link";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACTION_LABELS } from "@/lib/audit/describe";
import type { AuditFilters } from "@/lib/audit/filters";
import type { AuditActor } from "@/lib/audit/queries";
import { AUDIT_ACTIONS } from "@/lib/domain/audit";

const select =
  "h-9 max-w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** 조회하면 1페이지부터다(page 를 보내지 않는다). key는 cacheComponents가 보존한 입력값을 지운다. */
export function QueryForm({
  filters,
  actors,
}: {
  filters: Omit<AuditFilters, "page">;
  actors: readonly AuditActor[];
}) {
  const { from = "", to = "", actor = "", action = "" } = filters;
  // 목록에 없는 사용자로 거르는 중에 '전체'로 보이지 않게 한다.
  const unlisted = actor && actor !== "none" && !actors.some((a) => a.userId === actor);

  return (
    <Form
      key={`audit:${from}:${to}:${actor}:${action}`}
      action="/admin/audit-logs"
      className="flex flex-wrap items-end gap-2"
    >
      <div className="grid gap-2">
        <Label htmlFor="audit-from">시작일</Label>
        <Input id="audit-from" name="from" type="date" defaultValue={from} className="w-40" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="audit-to">종료일</Label>
        <Input id="audit-to" name="to" type="date" defaultValue={to} className="w-40" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="audit-actor">사용자</Label>
        <select id="audit-actor" name="actor" defaultValue={actor} className={select}>
          <option value="">전체 사용자</option>
          {actors.map((a) => (
            <option key={a.userId} value={a.userId}>
              {a.name}
              {a.isActive ? "" : " (비활성)"}
            </option>
          ))}
          <option value="none">(알 수 없음)</option>
          {unlisted && <option value={actor}>(목록에 없는 사용자)</option>}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="audit-action">행위</Label>
        <select id="audit-action" name="action" defaultValue={action} className={select}>
          <option value="">전체 행위</option>
          {AUDIT_ACTIONS.map((value) => (
            <option key={value} value={value}>
              {ACTION_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline">
        조회
      </Button>
      <Link href="/admin/audit-logs" className={buttonVariants({ variant: "ghost" })}>
        초기화
      </Link>
    </Form>
  );
}
