import Link from "next/link";
import { notFound } from "next/navigation";

import { Forbidden } from "@/components/auth/forbidden";
import { EventQrActions } from "@/components/staff/events/event-qr-actions";
import { EventQrView } from "@/components/staff/events/event-qr-view";
import { buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/guards";
import { buildWorkerUrl, createQrPngDataUrl, getAppBaseUrl } from "@/lib/events/qr";
import { getEventQr } from "@/lib/events/queries";
import { createClient } from "@/lib/supabase/server";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole("admin", "banquet");
  if (!session) return <Forbidden />;

  const { id } = await params;
  // undefined는 조회 실패, null은 없는 행사
  const event = await getEventQr(await createClient(), id).catch(() => undefined);
  if (event === null) notFound();

  let content = <Failure>행사를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</Failure>;
  if (event) {
    let url: string | null = null;
    try {
      url = buildWorkerUrl(getAppBaseUrl(), event.qr_token);
    } catch {
      content = (
        <Failure>QR에 넣을 서비스 주소(APP_BASE_URL)가 올바르게 설정되지 않았습니다.</Failure>
      );
    }
    if (url) {
      const image = await createQrPngDataUrl(url);
      content = (
        <>
          <EventQrView event={event} url={url} image={image} />
          <EventQrActions
            // 다른 행사로 이동하면 안내와 확인 단계를 새로 시작한다.
            key={event.id}
            id={event.id}
            updatedAt={event.updated_at}
            image={image}
            fileName={`행사QR_${event.event_date}.png`}
          />
        </>
      );
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-2xl font-bold">행사 QR</h1>
        <Link href="/events" className={buttonVariants({ variant: "outline", size: "sm" })}>
          행사 목록
        </Link>
      </div>
      {content}
    </div>
  );
}

function Failure({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}
