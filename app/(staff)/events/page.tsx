import Link from "next/link";

import { Forbidden } from "@/components/auth/forbidden";
import { EventTable } from "@/components/staff/events/event-table";
import { buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/guards";
import { listEvents } from "@/lib/events/queries";
import { createClient } from "@/lib/supabase/server";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const session = await requireRole("admin", "banquet");
  if (!session) return <Forbidden />;

  const requested = Number((await searchParams).page);
  const page = Number.isInteger(requested) && requested > 0 && requested <= 10_000 ? requested : 1;
  const result = await listEvents(await createClient(), page).catch(() => null);
  const pageLink = buttonVariants({ variant: "outline", size: "sm" });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">행사 관리</h1>
        <Link href="/events/new" className={buttonVariants()}>
          행사 등록
        </Link>
      </div>
      {!result ? (
        <p role="alert" className="text-sm text-destructive">
          행사 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      ) : result.events.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {page === 1 ? "등록된 행사가 없습니다." : "이 페이지에는 행사가 없습니다."}
        </p>
      ) : (
        <EventTable events={result.events} />
      )}
      {result && (page > 1 || result.hasNext) && (
        <nav aria-label="목록 페이지" className="flex items-center gap-3 text-sm">
          {page > 1 && (
            <Link href={`/events?page=${page - 1}`} className={pageLink}>
              이전
            </Link>
          )}
          <span>{page}페이지</span>
          {result.hasNext && (
            <Link href={`/events?page=${page + 1}`} className={pageLink}>
              다음
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
