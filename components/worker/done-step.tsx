import { COMPLETED_VIEW_TTL_SECONDS } from "@/lib/submission/constants";
import { readSignedContract } from "@/lib/submission/contract";
import { receiptNumber } from "@/lib/submission/receipt";

import { FinishButton } from "./finish-button";

const signedAtFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  dateStyle: "long",
  timeStyle: "short",
});

/** 접수 결과와 서명한 계약서. 계약서를 불러오지 못해도 접수 완료와 접수 번호는 보여 준다. */
export async function DoneStep({
  token,
  eventId,
  shiftId,
}: {
  token: string;
  eventId: string;
  shiftId: string;
}) {
  const contract = await readSignedContract({ eventId, shiftId }).catch((error: unknown) => {
    console.error("서명 계약서 조회 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
    return null;
  });

  return (
    <>
      <p>근무 신청과 근로계약 서명이 접수되었습니다.</p>
      <dl className="rounded-lg border p-4 text-center">
        <dt className="text-sm text-muted-foreground">접수 번호</dt>
        <dd className="font-mono text-2xl font-bold tracking-widest">{receiptNumber(shiftId)}</dd>
      </dl>
      <p className="text-sm text-muted-foreground break-keep">
        계약서는 서명 후 {COMPLETED_VIEW_TTL_SECONDS / 60}분 동안만 볼 수 있습니다. 접수 번호와 계약
        내용은 지금 화면을 캡처해 보관해 주세요.
      </p>

      {contract ? (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">서명한 계약서 보기</summary>
          <div className="mt-3 grid gap-3">
            <article className="text-sm leading-relaxed break-words whitespace-pre-wrap">
              {contract.body}
            </article>
            <p className="text-sm text-muted-foreground">
              서명 일시: {signedAtFormat.format(new Date(contract.signedAt))}
            </p>
            {/* data URL 이라 이미지 최적화 대상이 아니다. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={contract.signatureDataUrl}
              alt="서명"
              className="h-auto w-full rounded-md border border-input bg-white"
            />
          </div>
        </details>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          계약서를 불러오지 못했습니다. 화면을 새로 고쳐 다시 확인해 주세요.
        </p>
      )}

      <FinishButton token={token} />
    </>
  );
}
