"use client";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";

import { finishSubmission } from "@/app/w/[token]/actions";
import { Button } from "@/components/ui/button";

const subscribe = () => () => {};

/** 제출 세션을 끝낸다. 같은 휴대폰을 넘겨받은 사람이 계약서를 보지 못하게 한다. */
export function FinishButton({ token }: { token: string }) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // 스크립트가 준비되기 전에는 버튼을 막는다.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 지난 오류 메시지를 지운다.
  useLayoutEffect(() => () => setError(undefined), []);

  async function onClick() {
    setError(undefined);
    setPending(true);
    try {
      const result = await finishSubmission(token);
      if (result.ok) {
        // 문서를 새로 불러와 보존된 화면과 클라이언트 캐시를 버린다.
        window.location.replace(`/w/${token}`);
        return;
      }
      setError(result.error.message);
    } catch {
      setError("요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    }
    setPending(false);
  }

  return (
    <div className="grid gap-2">
      <Button type="button" size="lg" className="h-11" disabled={!ready || pending} onClick={onClick}>
        {pending ? "닫는 중..." : "확인 완료"}
      </Button>
      <p className="text-sm text-muted-foreground">
        누르면 이 휴대폰에서 계약서를 다시 볼 수 없습니다.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
