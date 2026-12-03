import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { resolveQrToken, type QrEntry } from "@/lib/events/public";
import { cn } from "@/lib/utils";

const NOTICES: Record<Exclude<QrEntry["state"], "ready"> | "error", string> = {
  invalid: "사용할 수 없는 QR입니다. 담당자에게 새 QR을 요청해 주세요.",
  not_open: "아직 접수를 시작하지 않았습니다. 담당자에게 문의해 주세요.",
  closed: "접수가 종료되었습니다.",
  error: "지금은 확인할 수 없습니다. 잠시 후 QR을 다시 찍어 주세요.",
};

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
    return <p role="alert">{NOTICES[entry?.state ?? "error"]}</p>;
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
      <Link href={`/w/${token}/info`} className={cn(buttonVariants({ size: "lg" }), "w-full")}>
        신청 시작
      </Link>
    </>
  );
}
