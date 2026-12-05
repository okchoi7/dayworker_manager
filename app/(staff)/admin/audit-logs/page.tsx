import { Forbidden } from "@/components/auth/forbidden";
import { LogTable } from "@/components/staff/audit-logs/log-table";
import { Pagination } from "@/components/staff/audit-logs/pagination";
import { QueryForm } from "@/components/staff/audit-logs/query-form";
import { parseAuditFilters } from "@/lib/audit/filters";
import { listAuditActors, listAuditLogs } from "@/lib/audit/queries";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireRole("admin");
  if (!session) return <Forbidden />;

  const parsed = parseAuditFilters(await searchParams);
  const client = await createClient();
  // undefined는 조회 실패, result의 null은 잘못된 조회 조건이다.
  const [actors, result] = await Promise.all([
    listAuditActors(client).catch(() => undefined),
    parsed.ok ? listAuditLogs(client, parsed.filters).catch(() => undefined) : null,
  ]);

  const note = "text-sm text-muted-foreground";

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">감사 로그</h1>
      {actors && <QueryForm filters={parsed.ok ? parsed.filters : {}} actors={actors} />}

      {!parsed.ok && (
        <p role="alert" className="text-sm text-destructive">
          {parsed.message}
        </p>
      )}
      {(actors === undefined || result === undefined) && (
        <p role="alert" className="text-sm text-destructive">
          정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}

      {parsed.ok && result && (
        <section aria-label="조회 결과" className="flex flex-col gap-4">
          <p className="text-sm">총 {result.total.toLocaleString("ko-KR")}건</p>
          {result.total === 0 ? (
            <p className={note}>조건에 맞는 감사 로그가 없습니다.</p>
          ) : (
            <>
              {result.rows.length === 0 ? (
                <p className={note}>이 페이지에는 기록이 없습니다.</p>
              ) : (
                <LogTable rows={result.rows} />
              )}
              <Pagination filters={parsed.filters} pageCount={result.pageCount} />
            </>
          )}
          <p className={note}>
            일시는 한국 시간입니다. 계정을 삭제한 사용자의 기록은 (알 수 없음)으로 표시됩니다.
          </p>
        </section>
      )}
    </div>
  );
}
