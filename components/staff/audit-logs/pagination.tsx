import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { AuditFilters } from "@/lib/audit/filters";

/** 조회 조건을 유지한 채 page 만 바꾼 주소 */
function pageHref({ page, ...filters }: AuditFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/audit-logs?${query}` : "/admin/audit-logs";
}

export function Pagination({ filters, pageCount }: { filters: AuditFilters; pageCount: number }) {
  const { page } = filters;
  const link = buttonVariants({ variant: "outline", size: "sm" });
  // 마지막 페이지를 넘은 주소에서는 '이전'이 마지막 페이지로 간다.
  const previous = Math.min(page - 1, pageCount);

  return (
    <nav aria-label="감사 로그 페이지" className="flex flex-wrap items-center gap-3 text-sm">
      {previous >= 1 && (
        <Link href={pageHref({ ...filters, page: previous })} className={link}>
          이전
        </Link>
      )}
      <span className="tabular-nums">
        {page} / {pageCount} 페이지
      </span>
      {page < pageCount && (
        <Link href={pageHref({ ...filters, page: page + 1 })} className={link}>
          다음
        </Link>
      )}
    </nav>
  );
}
