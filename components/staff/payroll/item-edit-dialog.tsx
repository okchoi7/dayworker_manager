"use client";

import { useLayoutEffect, useState, useTransition } from "react";

import { updatePayrollItem } from "@/app/(staff)/payroll/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { computeTotals, type PayAmounts } from "@/lib/payroll/pay";
import type { StoredPayrollItem } from "@/lib/payroll/preview";
import { formatWon } from "./format";

const FIELDS = [
  ["basePay", "base_pay", "기본급"],
  ["weeklyHolidayPay", "weekly_holiday_pay", "주휴수당"],
  ["nightPay", "night_pay", "야간수당"],
  ["overtimePay", "overtime_pay", "연장수당"],
  ["holidayPay", "holiday_pay", "휴일근로수당"],
  ["deduction", "deduction", "예수금"],
] as const;

type Draft = Record<keyof PayAmounts, string>;

const toDraft = (item: StoredPayrollItem) =>
  Object.fromEntries(FIELDS.map(([name, column]) => [name, String(item[column])])) as Draft;

/** 쉼표를 허용한 0 이상의 정수. 아니면 null. */
function toAmounts(draft: Draft): PayAmounts | null {
  const entries = FIELDS.map(([name]) => {
    const text = draft[name].replaceAll(",", "").trim();
    return [name, /^\d+$/.test(text) ? Number(text) : null] as const;
  });
  return entries.some(([, value]) => value === null)
    ? null
    : (Object.fromEntries(entries) as PayAmounts);
}

export function ItemEditDialog({
  item,
  label,
  onOpen,
  onSaved,
  onLocked,
}: {
  item: StoredPayrollItem;
  label: string;
  onOpen: () => void;
  onSaved: () => void;
  /** 마감되면 화면 갱신으로 이 대화상자가 사라지므로 안내는 표에서 보여 준다. */
  onLocked: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // 입력 폼은 저장값이 바뀌면 새로 만들어지므로 오류 안내는 여기에 둔다.
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setError(null);
  }

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 대화상자를 닫는다.
  useLayoutEffect(() => () => close(), []);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) return close();
        onOpen();
        setOpen(true);
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="outline" />} aria-label={`${label} 급여 수정`}>
        수정
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader className="pr-8">
          <DialogTitle>급여 수정</DialogTitle>
          <DialogDescription>
            {label}. 총급여, 고용보험, 차인지급액은 자동으로 다시 계산합니다.
          </DialogDescription>
        </DialogHeader>
        <EditForm
          key={item.updated_at}
          item={item}
          error={error}
          onError={setError}
          onSaved={() => {
            close();
            onSaved();
          }}
          onLocked={(message) => {
            close();
            onLocked(message);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
  item,
  error,
  onError,
  onSaved,
  onLocked,
}: {
  item: StoredPayrollItem;
  error: string | null;
  onError: (message: string | null) => void;
  onSaved: () => void;
  onLocked: (message: string) => void;
}) {
  const [draft, setDraft] = useState(() => toDraft(item));
  const [isPending, startTransition] = useTransition();
  const amounts = toAmounts(draft);
  const totals = amounts && computeTotals(amounts, item.applied_ins_rate);
  const payChanged =
    amounts !== null &&
    FIELDS.some(([name, column]) => name !== "deduction" && amounts[name] !== item[column]);

  function save() {
    if (!amounts) return onError("금액은 0 이상의 정수로 입력해 주세요.");
    if (!totals) return onError("예수금이 총급여에서 고용보험을 뺀 금액보다 클 수 없습니다.");
    onError(null);
    startTransition(async () => {
      try {
        const result = await updatePayrollItem({
          payrollItemId: item.id,
          updatedAt: item.updated_at,
          ...amounts,
        });
        // await 뒤의 갱신도 전환에 넣어야 갱신된 표와 함께 반영된다.
        startTransition(() => {
          if (result.ok) return onSaved();
          if (result.error.code === "LOCKED") return onLocked(result.error.message);
          const detail = Object.values(result.error.fieldErrors ?? {})[0]?.[0];
          onError(detail ? `${result.error.message} ${detail}` : result.error.message);
        });
      } catch {
        onError("요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <fieldset className="grid gap-3" disabled={isPending}>
        <legend className="sr-only">급여 항목</legend>
        {FIELDS.map(([name, , text]) => (
          <div key={name} className="grid grid-cols-[7rem_1fr] items-center gap-2">
            <Label htmlFor={`${item.id}-${name}`}>{text}</Label>
            <Input
              id={`${item.id}-${name}`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={11}
              className="text-right"
              value={draft[name]}
              onChange={(event) => {
                onError(null);
                setDraft((current) => ({ ...current, [name]: event.target.value }));
              }}
            />
          </div>
        ))}
      </fieldset>

      <dl className="grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 rounded-lg border bg-muted/50 p-3">
        <dt>총급여</dt>
        <dd className="text-right">{totals ? formatWon(totals.grossPay) : "-"}</dd>
        <dt>고용보험</dt>
        <dd className="text-right">{totals ? formatWon(totals.employmentInsurance) : "-"}</dd>
        <dt className="font-medium">차인지급액</dt>
        <dd className="text-right font-medium">{totals ? formatWon(totals.netPay) : "-"}</dd>
      </dl>

      {payChanged && (
        <p className="text-muted-foreground">
          급여 항목을 바꾸면 &apos;수기 수정&apos;으로 표시되고, 재계산할 때 유지할지 확인합니다.
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={isPending}>
          {isPending ? "저장 중..." : "저장"}
        </Button>
      </DialogFooter>
    </form>
  );
}
