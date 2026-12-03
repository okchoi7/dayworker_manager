import Image from "next/image";

import type { EventStatus } from "@/lib/domain/status";

const UNAVAILABLE: Record<EventStatus, string | null> = {
  draft: "QR 오픈 전이라 지금은 접속할 수 없습니다. 행사 관리에서 QR 오픈을 해 주세요.",
  open: null,
  closed: "종료한 행사라 지금은 접속할 수 없습니다.",
};

const isLocalUrl = (url: string) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

export type EventQrViewProps = {
  event: { name: string; event_date: string; work_place: string; status: EventStatus };
  url: string;
  /** PNG data URL */
  image: string;
};

/** 화면 표시와 인쇄를 겸한다. 인쇄에는 행사 정보, QR, 안내 문구만 남긴다. */
export function EventQrView({ event, url, image }: EventQrViewProps) {
  const unavailable = UNAVAILABLE[event.status];

  return (
    <div className="flex flex-col items-center gap-4">
      {unavailable && (
        <p role="status" className="text-sm text-destructive print:hidden">
          {unavailable}
        </p>
      )}
      {isLocalUrl(url) && (
        <p role="alert" className="text-sm text-destructive print:hidden">
          이 QR은 이 컴퓨터(localhost)를 가리켜 휴대폰에서 열 수 없습니다. 인쇄하기 전에
          APP_BASE_URL을 설정해 주세요.
        </p>
      )}
      {/* 다크 모드에서도 인쇄는 흰 바탕에 검은 글자 */}
      <section className="flex w-full max-w-md flex-col items-center gap-3 rounded-lg border p-6 text-center print:max-w-none print:break-inside-avoid print:border-0 print:bg-white print:text-black">
        <h2 className="text-xl font-bold break-keep print:text-3xl">{event.name}</h2>
        <p className="print:text-xl">
          {event.event_date} · {event.work_place}
        </p>
        <Image
          src={image}
          alt={`${event.name} 근무 신청 QR 코드`}
          width={1024}
          height={1024}
          unoptimized
          loading="eager"
          className="h-auto w-full max-w-72 bg-white print:max-w-[14cm]"
        />
        <p className="font-medium print:text-xl">휴대폰 카메라로 QR을 찍어 근무를 신청해 주세요.</p>
      </section>
      <p className="max-w-md text-xs break-all text-muted-foreground print:hidden">{url}</p>
    </div>
  );
}
