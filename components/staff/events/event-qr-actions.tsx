"use client";

import { useLayoutEffect, useState } from "react";

import { reissueQrToken } from "@/app/(staff)/events/actions";
import { RowError, useRowAction } from "@/components/staff/row-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EventQrActions({
  id,
  updatedAt,
  image,
  fileName,
}: {
  id: string;
  updatedAt: string;
  image: string;
  fileName: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [reissued, setReissued] = useState(false);
  const { run, error, isPending, clearError } = useRowAction();

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 확인 단계와 안내를 닫는다.
  useLayoutEffect(
    () => () => {
      setConfirming(false);
      setReissued(false);
      clearError();
    },
    // 숨겨지거나 사라질 때 한 번만 정리한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const reissue = () =>
    run(
      () => reissueQrToken({ id, updatedAt }),
      (ok) => {
        setConfirming(false);
        setReissued(ok);
      },
    );

  return (
    <div className="flex flex-col items-center gap-3 text-sm print:hidden">
      <div className="flex flex-wrap justify-center gap-2">
        <a href={image} download={fileName} className={cn(buttonVariants({ variant: "outline" }))}>
          PNG 저장
        </a>
        <Button variant="outline" onClick={() => window.print()}>
          인쇄
        </Button>
        {!confirming && (
          <Button
            variant="destructive"
            onClick={() => {
              clearError();
              setReissued(false);
              setConfirming(true);
            }}
          >
            QR 재발급
          </Button>
        )}
      </div>
      {confirming && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-destructive/40 p-3 text-center">
          <p>
            재발급하면 지금까지 저장하거나 인쇄한 QR은 바로 사용할 수 없게 됩니다. 재발급할까요?
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={isPending} onClick={reissue}>
              재발급
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={isPending}
              onClick={() => setConfirming(false)}
            >
              취소
            </Button>
          </div>
        </div>
      )}
      {reissued && (
        <p role="status">새 QR을 발급했습니다. 이전 QR 인쇄물은 폐기해 주세요.</p>
      )}
      <RowError message={error} />
    </div>
  );
}
