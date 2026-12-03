import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EVENT_STATUS_LABELS, type EventStatus } from "@/lib/domain/status";
import type { EventListItem } from "@/lib/events/queries";
import { EventStatusButton } from "./event-status-button";

const BADGE: Record<EventStatus, "outline" | "default" | "secondary"> = {
  draft: "outline",
  open: "default",
  closed: "secondary",
};

const HEADERS = ["행사일", "행사명", "상태", "제출 인원", "예상 인원", "관리"];

export function EventTable({ events }: { events: readonly EventListItem[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">행사 목록</caption>
        <thead className="border-b bg-muted/50 text-left">
          <tr>
            {HEADERS.map((label) => (
              <th key={label} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id} className="border-b align-top last:border-0">
              <td className="whitespace-nowrap px-3 py-3">{event.event_date}</td>
              <th scope="row" className="min-w-40 px-3 py-3 text-left font-medium">
                <Link
                  href={`/work-hours?event=${event.id}`}
                  className="underline-offset-4 hover:underline"
                >
                  {event.name}
                </Link>
              </th>
              <td className="px-3 py-3">
                <Badge variant={BADGE[event.status]}>{EVENT_STATUS_LABELS[event.status]}</Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-3">{event.submissions}명</td>
              <td className="whitespace-nowrap px-3 py-3">
                {event.expected_headcount === null ? "-" : `${event.expected_headcount}명`}
              </td>
              <td className="px-3 py-2">
                <div className="flex items-start gap-2">
                  <EventStatusButton id={event.id} name={event.name} status={event.status} />
                  <Link
                    href={`/events/${event.id}/qr`}
                    aria-label={`${event.name} QR`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    QR
                  </Link>
                  <Link
                    href={`/events/${event.id}/edit`}
                    aria-label={`${event.name} 수정`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    수정
                  </Link>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
