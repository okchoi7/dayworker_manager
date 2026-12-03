"use client";

import { useState, useTransition } from "react";

import type { ActionResult } from "@/lib/actions/result";

/** 목록의 행 단위 Server Action 실행. 실패 메시지와 진행 상태를 관리한다. */
export function useRowAction() {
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

export function RowError({ message }: { message: string | null }) {
  return (
    message && (
      <p role="alert" className="mt-1 min-w-40 text-destructive">
        {message}
      </p>
    )
  );
}
