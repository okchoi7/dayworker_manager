import { z } from "zod";

import { Forbidden } from "@/components/auth/forbidden";
import { DownloadButton } from "@/components/staff/payments/download-button";
import { PaymentTable } from "@/components/staff/payments/payment-table";
import { QueryForm } from "@/components/staff/payments/query-form";
import { formatWon } from "@/components/staff/payroll/format";
import { requireRole } from "@/lib/auth/guards";
import { getPaymentWeek, listClosedWeeks } from "@/lib/payments/queries";
import { createClient } from "@/lib/supabase/server";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ week?: string | string[] }>;
}) {
  const session = await requireRole("admin", "finance");
  if (!session) return <Forbidden />;

  const { week } = await searchParams;
  const weekParam = typeof week === "string" ? week : "";
  const valid = z.iso.date().safeParse(weekParam).success;

  const client = await createClient();
  // undefined는 조회 실패. view의 null은 조회 조건이 없거나 마감 주차가 아닌 경우다.
  const [weeks, view] = await Promise.all([
    listClosedWeeks(client).catch(() => undefined),
    // 주차를 지정했을 때만 계좌를 복호화한다.
    valid ? getPaymentWeek(client, weekParam, session.userId).catch(() => undefined) : null,
  ]);

  const note = "text-sm text-muted-foreground";
  const failed = weeks === undefined || view === undefined;
  // 서버(exportPaymentWeek)도 같은 조건으로 거부한다.
  const blockedReason =
    view &&
    (!view.memo.trim()
      ? "입금계좌표시내용이 없어 파일을 내려받을 수 없습니다."
      : view.rows.some((row) => row.bankName === null)
        ? "은행이 등록되지 않은 근로자가 있어 파일을 내려받을 수 없습니다."
        : view.rows.some((row) => row.accountMasked === null)
          ? "계좌번호를 확인할 수 없는 근로자가 있어 파일을 내려받을 수 없습니다."
          : null);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">지급 정보 조회</h1>
      {weeks && <QueryForm weeks={weeks} week={weekParam} />}

      {failed && (
        <p role="alert" className="text-sm text-destructive">
          정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
      {weeks?.length === 0 && <p className={note}>마감된 주차가 없습니다.</p>}
      {!weekParam && !!weeks?.length && <p className={note}>근무주간을 선택해 조회해 주세요.</p>}
      {weekParam && !valid && <p className={note}>날짜 형식이 올바르지 않습니다.</p>}
      {valid && view === null && (
        <p role="alert" className="text-sm text-destructive">
          마감된 주차가 아니어서 지급 정보를 조회할 수 없습니다.
        </p>
      )}

      {view && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">
            {view.label}
            <span className="ml-2 font-normal text-muted-foreground">
              {view.weekStart} ~ {view.weekEnd}
            </span>
          </h2>
          {view.rows.length === 0 ? (
            <p className={note}>지급 대상이 없습니다.</p>
          ) : (
            <>
              <p className="text-sm">
                인원 {view.headcount}명, 지급액 합계 {formatWon(view.totalNetPay)}
              </p>
              {!view.memo && (
                <p role="alert" className="text-sm text-destructive">
                  입금계좌표시내용이 설정되어 있지 않습니다. 관리자에게 코드 관리 설정을 요청해
                  주세요.
                </p>
              )}
              {view.rows.some((row) => row.accountMasked === null) && (
                <p role="alert" className="text-sm text-destructive">
                  계좌번호를 확인할 수 없는 근로자가 있습니다. 이체 전에 관리자에게 확인해 주세요.
                </p>
              )}
              {/* key에 마감 시각을 넣지 않는다. 재마감으로 거부한 안내가 갱신 때 사라진다. */}
              <DownloadButton
                key={view.weekStart}
                weekStart={view.weekStart}
                closedAt={view.closedAt}
                blockedReason={blockedReason || null}
              />
              <PaymentTable view={view} />
              <p className={note}>
                화면의 계좌번호는 뒤 4자리만 표시합니다. 다운로드 파일에는 전체 계좌번호가
                포함됩니다. 은행, 계좌번호, 예금주, 입금계좌표시내용은 현재 등록된 값입니다. 조회와
                다운로드 기록은 감사 로그에 남습니다.
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
