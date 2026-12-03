import { z } from "zod";

import { Forbidden } from "@/components/auth/forbidden";
import { PayrollTable } from "@/components/staff/payroll/payroll-table";
import { QueryForm } from "@/components/staff/payroll/query-form";
import { WeekActions } from "@/components/staff/payroll/week-actions";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/guards";
import { PAYROLL_WEEK_STATUS_LABELS } from "@/lib/domain/status";
import { getPayrollWeek, getReopenWarnings } from "@/lib/payroll/queries";
import { createClient } from "@/lib/supabase/server";

const closedAtFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  dateStyle: "long",
  timeStyle: "short",
});

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ week?: string | string[] }>;
}) {
  const session = await requireRole("admin", "hr");
  if (!session) return <Forbidden />;

  const { week } = await searchParams;
  const weekParam = typeof week === "string" ? week : "";
  const valid = z.iso.date().safeParse(weekParam).success;
  // undefined는 조회 실패, null은 조회 조건 없음 또는 잘못된 날짜
  const view = valid
    ? await getPayrollWeek(await createClient(), weekParam).catch(() => undefined)
    : null;

  const isAdmin = session.role === "admin";
  // 마감 취소 경고는 취소할 수 있는 admin 에게만 필요하다.
  const warnings =
    isAdmin && view?.status === "closed" && view.weekId
      ? await getReopenWarnings(await createClient(), view.weekId).catch(() => null)
      : null;

  const note = "text-sm text-muted-foreground";
  const box = "rounded-lg border bg-muted/50 p-3 text-sm";
  const overlapped = view?.rows.filter((row) => row.overlap) ?? [];
  const stale = view?.rows.filter((row) => row.state === "stale" || row.sourceChanged) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">급여 계산</h1>
      <QueryForm week={valid ? weekParam : ""} />

      {view === undefined && (
        <p role="alert" className="text-sm text-destructive">
          정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
      {!weekParam && <p className={note}>근무주간을 선택해 조회해 주세요.</p>}
      {weekParam && !valid && <p className={note}>날짜 형식이 올바르지 않습니다.</p>}

      {view && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">
              {view.label}
              <span className="ml-2 font-normal text-muted-foreground">
                {view.week.start} ~ {view.week.end}
              </span>
            </h2>
            <Badge variant={view.status === "none" ? "outline" : "secondary"}>
              {PAYROLL_WEEK_STATUS_LABELS[view.status]}
            </Badge>
          </div>

          {view.status === "closed" && (
            <p className={box}>
              마감된 주차입니다. 급여와 근무시간을 수정할 수 없습니다.
              {view.closedAt && ` 마감 일시: ${closedAtFormat.format(new Date(view.closedAt))}`}
            </p>
          )}
          {view.status === "draft" && view.reopenReason && (
            <p className={box}>마감이 취소된 적이 있습니다. 최근 취소 사유: {view.reopenReason}</p>
          )}
          <WeekActions
            // 마감과 취소로 상태가 바뀌어도 안내가 남도록 조회 대상으로만 새로 만든다.
            // 형제인 PayrollTable 과 key 가 겹치면 화면이 중복되므로 접두어를 붙인다.
            key={`actions-${view.week.start}`}
            weekStart={view.week.start}
            status={view.status}
            weekId={view.weekId}
            closedAt={view.closedAt}
            version={view.version}
            isAdmin={isAdmin}
            headcount={view.rows.filter((row) => row.stored).length}
            netTotal={view.rows.reduce((sum, row) => sum + (row.stored?.net_pay ?? 0), 0)}
            recalcNames={view.rows
              .filter((row) => view.recalcWorkerIds.includes(row.workerId))
              .map((row) => row.name)}
            missingNames={view.missing.map((row) => `${row.name}(${row.workDate})`)}
            manualChangedNames={view.rows
              .filter((row) => row.state === "manual" && row.sourceChanged)
              .map((row) => row.name)}
            overlapNames={overlapped.map((row) => row.name)}
            warnings={warnings}
          />
          {view.missing.length > 0 && (
            <div role="alert" className="rounded-lg border border-destructive/50 p-3 text-sm">
              <p className="font-medium text-destructive">
                근무시간을 입력하지 않은 근로자가 있습니다 ({view.missing.length}건)
              </p>
              <ul className="mt-1">
                {view.missing.map((row) => (
                  <li key={row.shiftId}>
                    {row.workDate} {row.name} {row.phone}
                  </li>
                ))}
              </ul>
              {view.status !== "closed" && (
                <p className="mt-1 text-muted-foreground">
                  연회 담당자가 근무시간을 입력해야 급여에 반영됩니다.
                </p>
              )}
            </div>
          )}
          {overlapped.length > 0 && (
            <p role="alert" className="rounded-lg border border-destructive/50 p-3 text-sm">
              근무시간이 겹치는 근로자가 있습니다: {overlapped.map((row) => row.name).join(", ")}. 겹친
              시간도 합산해 계산하므로 근무시간을 확인해 주세요.
            </p>
          )}
          {view.status !== "closed" && stale.length > 0 && (
            <p className={box}>
              계산한 뒤 근무시간이나 기준값이 달라진 근로자가 {stale.length}명 있습니다. 급여를 다시
              계산해 주세요.
            </p>
          )}

          {view.rows.length === 0 ? (
            <p className={note}>계산할 근무 건이 없습니다.</p>
          ) : (
            <PayrollTable
              // 조회 대상이 바뀌면 화면 상태를 새로 만든다.
              key={view.week.start}
              weekStart={view.week.start}
              closed={view.status === "closed"}
              rows={view.rows}
              missingCount={view.missing.length}
            />
          )}
        </section>
      )}
    </div>
  );
}
