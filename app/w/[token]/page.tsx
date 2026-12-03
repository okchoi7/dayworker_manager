import { connection } from "next/server";
import { Suspense } from "react";

import { WORKER_NOTICES } from "@/components/worker/notices";
import { StartButton } from "@/components/worker/start-button";
import { resolveQrToken } from "@/lib/events/public";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">근무 신청</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">확인하는 중...</p>}>
        <Entry params={params} />
      </Suspense>
    </>
  );
}

async function Entry({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection(); // 행사 상태는 요청마다 조회한다.

  const entry = await resolveQrToken(token).catch((error: unknown) => {
    // 설정 오류를 서버 로그에서 알 수 있게 한다. 토큰은 남기지 않는다.
    console.error("QR 확인 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
    return null;
  });

  if (entry?.state !== "ready") {
    return <p role="alert">{WORKER_NOTICES[entry?.state ?? "error"]}</p>;
  }

  const { name, eventDate, workPlace, workTask } = entry.event;
  const details = [
    ["행사", name],
    ["근무일", eventDate],
    ["근무장소", workPlace],
    ["업무", workTask],
  ];

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border p-4">
        {details.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium break-keep">{value}</dd>
          </div>
        ))}
      </dl>
      <StartButton token={token} />
    </>
  );
}
