"use client";

import { useLayoutEffect, useState, useTransition } from "react";

import { calculatePayroll } from "@/app/(staff)/payroll/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PayrollRowState } from "@/lib/payroll/preview";
import type { PayrollRow } from "@/lib/payroll/queries";
import { formatWon } from "./format";
import { ItemEditDialog } from "./item-edit-dialog";

const STATE_BADGES: Record<
  PayrollRowState,
  { label: string; variant: "outline" | "secondary" | "destructive" | "default" }
> = {
  not_calculated: { label: "미계산", variant: "outline" },
  current: { label: "계산됨", variant: "secondary" },
  stale: { label: "재계산 필요", variant: "destructive" },
  manual: { label: "수기 수정", variant: "default" },
};

const HOUR_HEADERS = ["일반", "야간", "연장", "휴일"];
const PAY_HEADERS = [
  "기본급",
  "주휴수당",
  "야간수당",
  "연장수당",
  "휴일수당",
  "총급여",
  "고용보험",
  "예수금",
  "차인지급액",
];

/** 저장된 값이 있으면 저장값, 없으면 계산 미리보기 */
function figures({ stored, computed }: PayrollRow) {
  if (stored) {
    return {
      hours: [stored.day_hours, stored.night_hours, stored.overtime_hours, stored.holiday_hours],
      pay: [
        stored.base_pay,
        stored.weekly_holiday_pay,
        stored.night_pay,
        stored.overtime_pay,
        stored.holiday_pay,
        stored.gross_pay,
        stored.employment_insurance,
        stored.deduction,
        stored.net_pay,
      ],
    };
  }
  if (!computed) return null;
  return {
    hours: [computed.dayHours, computed.nightHours, computed.overtimeHours, computed.holidayHours],
    pay: [
      computed.basePay,
      computed.weeklyHolidayPay,
      computed.nightPay,
      computed.overtimePay,
      computed.holidayPay,
      computed.grossPay,
      computed.employmentInsurance,
      computed.deduction,
      computed.netPay,
    ],
  };
}

type Message = { error: boolean; text: string };

export function PayrollTable({
  weekStart,
  closed,
  rows,
  missingCount,
}: {
  weekStart: string;
  closed: boolean;
  rows: readonly PayrollRow[];
  missingCount: number;
}) {
  const [message, setMessage] = useState<Message | null>(null);
  const [asking, setAsking] = useState(false);
  const [isPending, startTransition] = useTransition();

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 확인 단계와 안내를 닫는다.
  useLayoutEffect(
    () => () => {
      setAsking(false);
      setMessage(null);
    },
    [],
  );

  const manualCount = rows.filter((row) => row.state === "manual").length;
  const saved = rows.flatMap((row) => (row.stored ? [row] : []));
  const totals = PAY_HEADERS.map((_, index) =>
    saved.reduce((sum, row) => sum + figures(row)!.pay[index], 0),
  );

  function calculate(manualMode?: "keep" | "overwrite") {
    setAsking(false);
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await calculatePayroll({ weekStart, manualMode });
        let next: Message;
        if (result.ok) {
          const { saved: count, kept } = result.data;
          next = {
            error: false,
            text:
              `${count}명의 급여를 계산해 저장했습니다.` +
              (kept ? ` 수기 수정 ${kept}명은 유지했습니다.` : ""),
          };
        } else {
          const workerId = result.error.fieldErrors?.workerId?.[0];
          const worker = rows.find((row) => row.workerId === workerId);
          next = {
            error: true,
            text: worker
              ? `${worker.name} ${worker.phone}: ${result.error.message}`
              : result.error.message,
          };
        }
        // await 뒤의 갱신도 전환에 넣어야 안내가 갱신된 표와 함께 나타난다.
        startTransition(() => setMessage(next));
      } catch {
        setMessage({ error: true, text: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {!closed && (
          <Button
            disabled={isPending}
            onClick={() => (manualCount > 0 ? setAsking(true) : calculate())}
          >
            {isPending ? "처리 중..." : saved.length > 0 ? "급여 재계산" : "급여 계산"}
          </Button>
        )}
        {!closed && missingCount > 0 && (
          <span className="text-muted-foreground">
            근무시간 미입력 {missingCount}건은 계산에서 제외됩니다.
          </span>
        )}
        {/* 마감된 뒤에는 이전 계산, 저장 안내를 숨기고 오류만 남긴다. */}
        {message && (!closed || message.error) && (
          <p
            role={message.error ? "alert" : "status"}
            className={message.error ? "text-destructive" : undefined}
          >
            {message.text}
          </p>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm whitespace-nowrap">
          <caption className="sr-only">근로자별 근무시간과 급여</caption>
          <thead className="border-b bg-muted/50">
            <tr>
              <th scope="col" className="sticky left-0 bg-muted px-3 py-2 text-left font-medium">
                근로자
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                상태
              </th>
              {HOUR_HEADERS.map((label) => (
                <th key={label} scope="col" className="px-3 py-2 text-right font-medium">
                  {label}(h)
                </th>
              ))}
              {PAY_HEADERS.map((label) => (
                <th key={label} scope="col" className="px-3 py-2 text-right font-medium">
                  {label}
                </th>
              ))}
              {!closed && (
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  수정
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const values = figures(row);
              const badge = STATE_BADGES[row.state];
              const label = `${row.name} ${row.phone}`;
              // 저장값과 다른 계산값은 총급여로 알려 준다.
              const recalculated =
                row.stored && row.computed && (row.state === "stale" || row.sourceChanged)
                  ? row.computed.grossPay
                  : null;
              return (
                <tr key={row.workerId} className="border-b align-top last:border-0">
                  <th scope="row" className="sticky left-0 bg-background px-3 py-3 text-left font-medium">
                    {row.name}
                    <span className="block font-normal text-muted-foreground">{row.phone}</span>
                  </th>
                  <td className="px-3 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      {row.state === "manual" && row.sourceChanged && (
                        <span className="text-destructive">근무 정보 변경됨</span>
                      )}
                      {recalculated !== null && (
                        <span className="text-muted-foreground">
                          자동 계산 총급여 {formatWon(recalculated)}
                        </span>
                      )}
                      {row.overlap && <span className="text-destructive">근무시간 겹침</span>}
                    </div>
                  </td>
                  {values ? (
                    <>
                      {values.hours.map((value, index) => (
                        <td key={HOUR_HEADERS[index]} className="px-3 py-3 text-right tabular-nums">
                          {value}
                        </td>
                      ))}
                      {values.pay.map((value, index) => (
                        <td
                          key={PAY_HEADERS[index]}
                          className={`px-3 py-3 text-right tabular-nums ${row.stored ? "" : "text-muted-foreground"}`}
                        >
                          {value.toLocaleString("ko-KR")}
                        </td>
                      ))}
                    </>
                  ) : (
                    <td
                      colSpan={HOUR_HEADERS.length + PAY_HEADERS.length}
                      className="px-3 py-3 text-destructive"
                    >
                      {row.error}
                    </td>
                  )}
                  {!closed && (
                    <td className="px-3 py-2">
                      {row.stored ? (
                        <ItemEditDialog
                          item={row.stored}
                          label={label}
                          onOpen={() => setMessage(null)}
                          onSaved={() => setMessage({ error: false, text: `${label} 저장했습니다.` })}
                          onLocked={(text) => setMessage({ error: true, text: `${label}: ${text}` })}
                        />
                      ) : (
                        <span className="text-muted-foreground">계산 후</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {saved.length > 0 && (
            <tfoot className="border-t bg-muted/50 font-medium">
              <tr>
                <th scope="row" className="sticky left-0 bg-muted px-3 py-2 text-left">
                  저장된 합계 {saved.length}명
                </th>
                <td colSpan={1 + HOUR_HEADERS.length} />
                {totals.map((value, index) => (
                  <td key={PAY_HEADERS[index]} className="px-3 py-2 text-right tabular-nums">
                    {value.toLocaleString("ko-KR")}
                  </td>
                ))}
                {!closed && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {saved.length < rows.length && (
        <p className="text-sm text-muted-foreground">
          흐린 금액은 아직 저장하지 않은 계산 미리보기입니다.
        </p>
      )}

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader className="pr-8">
            <DialogTitle>수기 수정 항목이 있습니다</DialogTitle>
            <DialogDescription>
              {manualCount}명의 급여 항목을 직접 수정했습니다. 재계산할 때 수정한 값을 어떻게
              처리할까요? 예수금은 어느 쪽을 골라도 유지합니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              취소
            </Button>
            <Button variant="outline" onClick={() => calculate("overwrite")}>
              자동 계산값으로 덮어쓰기
            </Button>
            <Button onClick={() => calculate("keep")}>수정한 값 유지</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
