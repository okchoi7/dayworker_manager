"use client";

import { useLayoutEffect, useState, useTransition } from "react";

import { downloadPaymentExcel } from "@/app/(staff)/payments/actions";
import { Button } from "@/components/ui/button";

type Message = { error: boolean; text: string };

const FAILED = "요청에 실패했습니다. 잠시 후 다시 시도해 주세요.";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** 파일 내용은 상태에 두지 않고 저장 직후 주소를 해제한다. */
function saveFile(fileName: string, contentBase64: string) {
  const bytes = Uint8Array.from(atob(contentBase64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // 다운로드가 시작되기 전에 해제하지 않도록 한 박자 늦춘다.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function DownloadButton({
  weekStart,
  closedAt,
  blockedReason,
}: {
  weekStart: string;
  /** 화면에서 본 마감 시각 */
  closedAt: string;
  /** 파일을 만들 수 없는 이유. 없으면 null */
  blockedReason: string | null;
}) {
  const [message, setMessage] = useState<Message | null>(null);
  const [isPending, startTransition] = useTransition();

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 안내를 지운다.
  useLayoutEffect(() => () => setMessage(null), []);

  function download() {
    setMessage(null);
    startTransition(async () => {
      let next: Message;
      try {
        const result = await downloadPaymentExcel({ weekStart, closedAt });
        if (result.ok) {
          saveFile(result.data.fileName, result.data.contentBase64);
          next = { error: false, text: `${result.data.fileName} 파일을 내려받았습니다.` };
        } else {
          next = { error: true, text: result.error.message };
        }
      } catch {
        next = { error: true, text: FAILED };
      }
      // await 뒤의 갱신도 전환에 넣어야 안내가 갱신된 화면과 함께 나타난다.
      startTransition(() => setMessage(next));
    });
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={download} disabled={isPending || blockedReason !== null}>
        {isPending ? "파일 만드는 중..." : "엑셀 다운로드"}
      </Button>
      {blockedReason && <p className="text-sm text-muted-foreground">{blockedReason}</p>}
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={`text-sm break-all ${message.error ? "text-destructive" : ""}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
