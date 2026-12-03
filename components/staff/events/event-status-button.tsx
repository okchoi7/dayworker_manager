"use client";

import { useLayoutEffect, useState } from "react";

import { changeEventStatus } from "@/app/(staff)/events/actions";
import { RowError, useRowAction } from "@/components/staff/row-action";
import { Button } from "@/components/ui/button";
import { EVENT_TRANSITIONS, type EventStatus } from "@/lib/domain/status";

/** 현재 상태에서 할 수 있는 전환. QR 수집을 끊거나 다시 여는 동작은 한 번 더 확인한다. */
const ACTIONS: Record<EventStatus, { label: string; confirm: string | null }> = {
  draft: { label: "QR 오픈", confirm: null },
  open: { label: "종료", confirm: "종료할까요?" },
  closed: { label: "재오픈", confirm: "다시 열까요?" },
};

export function EventStatusButton({
  id,
  name,
  status,
}: {
  id: string;
  name: string;
  status: EventStatus;
}) {
  const [confirming, setConfirming] = useState(false);
  const { run, error, isPending, clearError } = useRowAction();
  const { label, confirm } = ACTIONS[status];

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 확인 단계와 오류를 닫는다.
  useLayoutEffect(
    () => () => {
      setConfirming(false);
      clearError();
    },
    // 숨겨지거나 사라질 때 한 번만 정리한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const change = () =>
    run(
      () => changeEventStatus({ id, from: status, to: EVENT_TRANSITIONS[status][0] }),
      () => setConfirming(false),
    );

  return (
    <div>
      {confirming ? (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span>{confirm}</span>
          <Button size="sm" disabled={isPending} onClick={change}>
            확인
          </Button>
          <Button size="sm" variant="ghost" disabled={isPending} onClick={() => setConfirming(false)}>
            취소
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant={status === "open" ? "outline" : "default"}
          disabled={isPending}
          aria-label={`${name} ${label}`}
          onClick={() => {
            clearError();
            if (confirm) setConfirming(true);
            else change();
          }}
        >
          {label}
        </Button>
      )}
      <RowError message={error} />
    </div>
  );
}
