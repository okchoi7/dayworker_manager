import Form from "next/form";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { ClosedWeek } from "@/lib/payments/queries";

/**
 * 마감된 주차만 고른다. key는 cacheComponents가 보존한 선택값을 지운다.
 * 조회할 때마다 계좌 복호화 로그가 남으므로 주차별 링크(prefetch) 대신 폼으로 보낸다.
 */
export function QueryForm({ weeks, week }: { weeks: readonly ClosedWeek[]; week: string }) {
  const selected = weeks.some((option) => option.weekStart === week) ? week : "";
  return (
    <Form key={`week:${selected}`} action="/payments" className="flex flex-wrap items-end gap-2">
      <div className="grid gap-2">
        <Label htmlFor="payments-week">근무주간(마감 주차)</Label>
        <select
          id="payments-week"
          name="week"
          required
          defaultValue={selected}
          className="h-9 max-w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">주차를 선택해 주세요</option>
          {weeks.map((option) => (
            <option key={option.weekStart} value={option.weekStart}>
              {option.year}년 {option.label} ({option.weekStart} ~ {option.weekEnd})
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline">
        조회
      </Button>
    </Form>
  );
}
