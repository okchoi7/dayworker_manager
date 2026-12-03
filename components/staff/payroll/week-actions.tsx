"use client";

import { useLayoutEffect, useState, useTransition } from "react";

import { closePayrollWeek, reopenPayrollWeek } from "@/app/(staff)/payroll/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { PayrollWeekStatus } from "@/lib/domain/status";
import type { ReopenWarnings } from "@/lib/payroll/queries";
import { formatWon } from "./format";

type Message = { error: boolean; text: string };

const FAILED = "요청에 실패했습니다. 잠시 후 다시 시도해 주세요.";
// 화면이 낡아 다시 조회하는 오류. 대화상자를 닫고 갱신된 화면 옆에 안내한다.
const OUTDATED = ["CONFLICT", "LOCKED", "INVALID_STATE", "NOT_FOUND"];

export function WeekActions({
  weekStart,
  status,
  weekId,
  closedAt,
  version,
  isAdmin,
  headcount,
  netTotal,
  recalcNames,
  missingNames,
  manualChangedNames,
  overlapNames,
  warnings,
}: {
  weekStart: string;
  status: PayrollWeekStatus;
  weekId: string | null;
  closedAt: string | null;
  version: string;
  isAdmin: boolean;
  /** 저장한 급여 항목 수 */
  headcount: number;
  netTotal: number;
  /** 다시 계산해야 마감할 수 있는 근로자 */
  recalcNames: string[];
  missingNames: string[];
  manualChangedNames: string[];
  overlapNames: string[];
  /** 마감 취소 전 알릴 이력. 확인하지 못하면 null */
  warnings: ReopenWarnings | null;
}) {
  const [dialog, setDialog] = useState<"close" | "reopen" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  // 대화상자를 연 채로 보여 주는 오류(입력을 잃지 않는다)
  const [error, setError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 대화상자와 안내를 닫는다.
  useLayoutEffect(
    () => () => {
      setDialog(null);
      setMessage(null);
    },
    [],
  );

  function open(next: "close" | "reopen") {
    setMessage(null);
    setError(null);
    setAcknowledged(false);
    setReason("");
    setDialog(next);
  }

  function run(
    action: () => Promise<
      { ok: true; text: string } | { ok: false; code: string; text: string }
    >,
  ) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        // await 뒤의 갱신도 전환에 넣어야 안내가 갱신된 화면과 함께 나타난다.
        startTransition(() => {
          if (result.ok || OUTDATED.includes(result.code)) {
            setDialog(null);
            setMessage({ error: !result.ok, text: result.text });
          } else {
            setError(result.text);
          }
        });
      } catch {
        setError(FAILED);
      }
    });
  }

  const close = () =>
    run(async () => {
      const result = await closePayrollWeek({
        weekStart,
        version,
        acknowledgeMissing: acknowledged,
      });
      return result.ok
        ? { ok: true, text: `${result.data.headcount}명의 급여를 마감했습니다.` }
        : { ok: false, code: result.error.code, text: result.error.message };
    });

  const reopen = () =>
    run(async () => {
      const result = await reopenPayrollWeek({ payrollWeekId: weekId, closedAt, reason });
      if (result.ok) return { ok: true, text: "마감을 취소했습니다." };
      const detail = result.error.fieldErrors?.reason?.[0];
      return { ok: false, code: result.error.code, text: detail ?? result.error.message };
    });

  const canClose = status === "draft" && headcount > 0;
  const canReopen = status === "closed" && isAdmin;
  if (!canClose && !canReopen && !message) return null;

  const alert = error && (
    <p role="alert" className="text-destructive">
      {error}
    </p>
  );

  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      {canClose && (
        <>
          <Button
            variant="outline"
            disabled={isPending || recalcNames.length > 0}
            onClick={() => open("close")}
          >
            마감 확정
          </Button>
          {recalcNames.length > 0 && (
            <p className="text-muted-foreground">
              다시 계산해야 마감할 수 있습니다: {recalcNames.join(", ")}
            </p>
          )}
        </>
      )}
      {canReopen && (
        <Button variant="outline" disabled={isPending} onClick={() => open("reopen")}>
          마감 취소
        </Button>
      )}
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={message.error ? "text-destructive" : undefined}
        >
          {message.text}
        </p>
      )}

      <Dialog
        open={canClose && dialog === "close"}
        onOpenChange={(next) => !next && setDialog(null)}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader className="pr-8">
            <DialogTitle>급여 마감 확정</DialogTitle>
            <DialogDescription>
              마감하면 이 주의 급여와 근무시간을 수정할 수 없습니다. 마감 취소는 관리자만 할 수
              있습니다.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 rounded-lg border bg-muted/50 p-3">
            <dt>대상 인원</dt>
            <dd className="text-right">{headcount}명</dd>
            <dt className="font-medium">차인지급액 합계</dt>
            <dd className="text-right font-medium">{formatWon(netTotal)}</dd>
          </dl>
          {manualChangedNames.length > 0 && (
            <p className="text-destructive">
              직접 수정한 뒤 근무 정보가 바뀐 근로자: {manualChangedNames.join(", ")}. 수정한 금액
              그대로 마감합니다.
            </p>
          )}
          {overlapNames.length > 0 && (
            <p className="text-destructive">
              근무시간이 겹치는 근로자: {overlapNames.join(", ")}. 겹친 시간도 합산한 금액입니다.
            </p>
          )}
          {missingNames.length > 0 && (
            <>
              <p className="text-destructive">
                근무시간 미입력 {missingNames.length}건은 급여에 포함되지 않습니다:{" "}
                {missingNames.join(", ")}. 마감을 취소하기 전에는 시간을 입력할 수 없습니다.
              </p>
              <Label className="items-start gap-3 leading-normal">
                <Checkbox
                  className="mt-0.5"
                  checked={acknowledged}
                  disabled={isPending}
                  onCheckedChange={(checked) => setAcknowledged(checked === true)}
                />
                미입력 건을 제외하고 마감하는 것을 확인했습니다.
              </Label>
            </>
          )}
          {alert}
          <DialogFooter>
            <Button variant="ghost" disabled={isPending} onClick={() => setDialog(null)}>
              취소
            </Button>
            <Button
              disabled={isPending || (missingNames.length > 0 && !acknowledged)}
              onClick={close}
            >
              {isPending ? "처리 중..." : "마감하기"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={canReopen && dialog === "reopen"}
        onOpenChange={(next) => !next && setDialog(null)}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader className="pr-8">
            <DialogTitle>마감 취소</DialogTitle>
            <DialogDescription>
              급여와 근무시간을 다시 수정할 수 있게 됩니다. 다시 마감하려면 급여를 재계산해야 합니다.
            </DialogDescription>
          </DialogHeader>
          {warnings === null ? (
            <p role="alert" className="text-destructive">
              지급 파일 다운로드와 명세서 발송 이력을 확인하지 못했습니다. 이미 지급했는지 확인해
              주세요.
            </p>
          ) : (
            (warnings.downloaded > 0 || warnings.sent > 0) && (
              <p role="alert" className="rounded-lg border border-destructive/50 p-3">
                이 주차는 지급 파일을 {warnings.downloaded}회 내려받았고 명세서를 {warnings.sent}건
                발송했습니다. 이력은 지워지지 않으므로, 금액을 바꾸면 이미 지급하거나 안내한 내용과
                달라질 수 있습니다.
              </p>
            )
          )}
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              reopen();
            }}
          >
            <div className="grid gap-2">
              <Label htmlFor="reopen-reason">취소 사유 (필수)</Label>
              <textarea
                id="reopen-reason"
                required
                rows={3}
                maxLength={500}
                disabled={isPending}
                value={reason}
                onChange={(event) => {
                  setError(null);
                  setReason(event.target.value);
                }}
                aria-describedby="reopen-reason-help"
                className="w-full rounded-md border border-input bg-transparent px-2.5 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm dark:bg-input/30"
              />
              <p id="reopen-reason-help" className="text-muted-foreground">
                감사 로그에 남습니다. 근로자 이름, 연락처 같은 개인정보는 적지 마세요.
              </p>
            </div>
            {alert}
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={isPending}
                onClick={() => setDialog(null)}
              >
                닫기
              </Button>
              <Button type="submit" disabled={isPending || !reason.trim()}>
                {isPending ? "처리 중..." : "마감 취소하기"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
