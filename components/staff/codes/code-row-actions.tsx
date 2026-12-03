"use client";

import { useState, useTransition } from "react";

import { deleteHoliday, deleteRate, updateBank } from "@/app/(staff)/admin/codes/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/actions/result";
import type { BankRow } from "@/lib/types/database";

function useRowAction() {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, onDone?: (ok: boolean) => void) {
    setError(null);
    startTransition(async () => {
      let ok = false;
      try {
        const result = await action();
        ok = result.ok;
        if (!result.ok) setError(result.error.message);
      } catch {
        setError("요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      }
      onDone?.(ok);
    });
  }

  return { run, error, isPending, clearError: () => setError(null) };
}

function RowError({ message }: { message: string | null }) {
  return (
    message && (
      <p role="alert" className="mt-1 min-w-40 text-destructive">
        {message}
      </p>
    )
  );
}

function DeleteButton({ label, onDelete }: { label: string; onDelete: () => Promise<ActionResult> }) {
  const [confirming, setConfirming] = useState(false);
  const { run, error, isPending, clearError } = useRowAction();

  return (
    <div>
      {confirming ? (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span>삭제할까요?</span>
          <Button
            size="sm"
            variant="destructive"
            disabled={isPending}
            onClick={() => run(onDelete, () => setConfirming(false))}
          >
            확인
          </Button>
          <Button size="sm" variant="ghost" disabled={isPending} onClick={() => setConfirming(false)}>
            취소
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="outline"
          aria-label={`${label} 삭제`}
          onClick={() => {
            clearError();
            setConfirming(true);
          }}
        >
          삭제
        </Button>
      )}
      <RowError message={error} />
    </div>
  );
}

export function DeleteRateButton({
  kind,
  id,
  label,
}: {
  kind: "wage" | "insurance";
  id: string;
  label: string;
}) {
  return <DeleteButton label={label} onDelete={() => deleteRate({ kind, id })} />;
}

export function DeleteHolidayButton({ id, label }: { id: string; label: string }) {
  return <DeleteButton label={label} onDelete={() => deleteHoliday({ id })} />;
}

export function BankTableRow({ bank }: { bank: Pick<BankRow, "id" | "code" | "name" | "is_active"> }) {
  /** 저장 전 입력값. null이면 서버의 현재 이름 */
  const [draft, setDraft] = useState<string | null>(null);
  const { run, error, isPending } = useRowAction();

  const name = draft ?? bank.name;
  const save = (next: { name: string; isActive: boolean }) =>
    run(
      () => updateBank({ id: bank.id, ...next }),
      (ok) => ok && setDraft(null),
    );

  return (
    <tr className="border-b align-top last:border-0">
      <th scope="row" className="px-3 py-3 text-left font-medium">
        {bank.code}
      </th>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <Input
            aria-label={`${bank.code} 은행명`}
            className="min-w-32"
            value={name}
            disabled={isPending}
            onChange={(e) => setDraft(e.target.value)}
          />
          {name !== bank.name && (
            <Button size="sm" disabled={isPending} onClick={() => save({ name, isActive: bank.is_active })}>
              저장
            </Button>
          )}
        </div>
        <RowError message={error} />
      </td>
      <td className="px-3 py-3">
        <Badge variant={bank.is_active ? "secondary" : "destructive"}>
          {bank.is_active ? "사용" : "중지"}
        </Badge>
      </td>
      <td className="px-3 py-2">
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          aria-label={`${bank.name} ${bank.is_active ? "비활성화" : "재활성화"}`}
          onClick={() => save({ name: bank.name, isActive: !bank.is_active })}
        >
          {bank.is_active ? "비활성화" : "재활성화"}
        </Button>
      </td>
    </tr>
  );
}
