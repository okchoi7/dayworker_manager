import { z } from "zod";

import { Forbidden } from "@/components/auth/forbidden";
import { HoursTable } from "@/components/staff/work-hours/hours-table";
import { QueryForm } from "@/components/staff/work-hours/query-form";
import { requireRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import {
  listEventOptions,
  listShiftsByEvent,
  listShiftsByWeek,
  WORK_HOURS_LIMIT,
} from "@/lib/work-hours/queries";

const first = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ event?: string | string[]; week?: string | string[] }>;
}) {
  const session = await requireRole("admin", "banquet");
  if (!session) return <Forbidden />;

  const params = await searchParams;
  const weekParam = first(params.week);
  const eventParam = weekParam ? "" : first(params.event);
  const client = await createClient();

  // undefined는 조회 실패, null은 조회 조건 없음 또는 없는 대상
  const [options, byEvent, byWeek] = await Promise.all([
    listEventOptions(client).catch(() => undefined),
    eventParam ? listShiftsByEvent(client, eventParam).catch(() => undefined) : null,
    z.iso.date().safeParse(weekParam).success
      ? listShiftsByWeek(client, weekParam).catch(() => undefined)
      : null,
  ]);

  // 목록 상한 밖의 행사를 링크로 열어도 선택값에 보이게 한다.
  const events = [...(options ?? [])];
  if (byEvent && !events.some((event) => event.id === byEvent.event.id)) events.push(byEvent.event);

  const failed = options === undefined || byEvent === undefined || byWeek === undefined;
  const result = byWeek ?? byEvent;
  const note = "text-sm text-muted-foreground";

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">근무시간 입력</h1>
      <QueryForm events={events} eventId={byEvent?.event.id ?? ""} week={byWeek ? weekParam : ""} />

      {failed && (
        <p role="alert" className="text-sm text-destructive">
          정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
      {!eventParam && !weekParam && <p className={note}>행사 또는 근무주간을 선택해 조회해 주세요.</p>}
      {eventParam && byEvent === null && <p className={note}>행사를 찾을 수 없습니다.</p>}
      {weekParam && byWeek === null && <p className={note}>날짜 형식이 올바르지 않습니다.</p>}

      {result && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">
            {byWeek
              ? `${byWeek.week.start} ~ ${byWeek.week.end}`
              : byEvent && `${byEvent.event.event_date} ${byEvent.event.name}`}
          </h2>
          {result.rows.some((row) => row.readOnlyReason === "event_not_closed") && (
            <p className="rounded-lg border bg-muted/50 p-3 text-sm">
              종료하지 않은 행사는 근무시간을 입력할 수 없습니다. 행사 관리에서 종료해 주세요.
            </p>
          )}
          {result.rows.some((row) => row.readOnlyReason === "week_closed") && (
            <p className="rounded-lg border bg-muted/50 p-3 text-sm">
              급여가 마감된 주차의 근무 건은 수정할 수 없습니다.
            </p>
          )}
          {result.truncated && (
            <p role="alert" className="text-sm text-destructive">
              근무 건이 많아 {WORK_HOURS_LIMIT}건만 표시합니다. 행사별로 조회해 주세요.
            </p>
          )}
          {result.rows.length === 0 ? (
            <p className={note}>제출한 근무자가 없습니다.</p>
          ) : (
            <>
              <p className={note}>실근무 시간이 신청 시간과 달라도 계약서는 다시 작성하지 않습니다.</p>
              <HoursTable
                // 조회 대상이 바뀌면 입력 상태를 새로 만든다.
                key={byWeek ? `week:${byWeek.week.start}` : `event:${byEvent?.event.id}`}
                rows={result.rows}
                showEvent={Boolean(byWeek)}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
