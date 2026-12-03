"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { viewContract } from "@/app/(staff)/work-hours/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ContractView } from "@/lib/work-hours/contract";

const signedAtFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  dateStyle: "long",
  timeStyle: "short",
});

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; contract: ContractView; imageFailed: boolean };

/** 열 때마다 서버에서 새로 읽고(감사 로그 기록), 닫으면 내용을 버린다. */
export function ContractDialog({ shiftId, label }: { shiftId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ status: "loading" });
  // 닫거나 다시 연 뒤에 도착한 이전 요청의 응답은 버린다.
  const request = useRef(0);

  function close() {
    request.current += 1;
    setOpen(false);
    setState({ status: "loading" });
  }

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 계약 내용을 남기지 않는다.
  useLayoutEffect(() => () => close(), []);

  async function load() {
    const current = ++request.current;
    setOpen(true);
    setState({ status: "loading" });
    let next: State;
    try {
      const result = await viewContract({ shiftId });
      next = result.ok
        ? { status: "ready", contract: result.data, imageFailed: false }
        : { status: "error", message: result.error.message };
    } catch {
      next = { status: "error", message: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." };
    }
    if (request.current === current) setState(next);
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? void load() : close())}>
      <DialogTrigger render={<Button size="sm" variant="outline" />} aria-label={`${label} 계약서 보기`}>
        보기
      </DialogTrigger>
      {/* 닫기 버튼이 밀려나지 않도록 본문만 스크롤한다. */}
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
        <DialogHeader className="pr-8">
          <DialogTitle>서명한 근로계약서</DialogTitle>
          <DialogDescription>
            {label}. 실근무 시간이 신청 시간과 달라도 계약서는 다시 작성하지 않습니다.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          {state.status === "loading" && <p role="status">불러오는 중...</p>}
          {state.status === "error" && (
            <p role="alert" className="text-destructive">
              {state.message}
            </p>
          )}
          {state.status === "ready" && (
            <>
              <article className="leading-relaxed break-words whitespace-pre-wrap">
                {state.contract.body}
              </article>
              <p className="text-muted-foreground">
                서명 일시: {signedAtFormat.format(new Date(state.contract.signedAt))}
              </p>
              {state.imageFailed ? (
                <p role="alert" className="text-destructive">
                  서명 이미지를 불러오지 못했습니다. 계약서를 닫고 다시 열어 주세요.
                </p>
              ) : (
                // 곧 만료되는 주소라 이미지 최적화를 거치지 않는다.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={state.contract.signatureUrl}
                  alt="서명"
                  referrerPolicy="no-referrer"
                  onError={() => setState({ ...state, imageFailed: true })}
                  className="h-auto w-full max-w-sm shrink-0 rounded-md border border-input bg-white"
                />
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
