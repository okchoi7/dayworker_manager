import Form from "next/form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EVENT_STATUS_LABELS, type EventStatus } from "@/lib/domain/status";

type EventOption = { id: string; name: string; event_date: string; status: EventStatus };

/** 행사 또는 근무주간 중 하나로 조회한다. key는 cacheComponents가 보존한 선택값을 지운다. */
export function QueryForm({
  events,
  eventId,
  week,
}: {
  events: readonly EventOption[];
  eventId: string;
  week: string;
}) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:gap-8">
      <Form key={`event:${eventId}`} action="/work-hours" className="flex flex-wrap items-end gap-2">
        <div className="grid gap-2">
          <Label htmlFor="work-hours-event">행사</Label>
          <select
            id="work-hours-event"
            name="event"
            required
            defaultValue={eventId}
            className="h-9 max-w-80 rounded-md border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">행사를 선택해 주세요</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.event_date} {event.name} ({EVENT_STATUS_LABELS[event.status]})
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">
          행사 조회
        </Button>
      </Form>
      <Form key={`week:${week}`} action="/work-hours" className="flex flex-wrap items-end gap-2">
        <div className="grid gap-2">
          <Label htmlFor="work-hours-week">근무주간(날짜 선택)</Label>
          <Input id="work-hours-week" name="week" type="date" required defaultValue={week} className="w-44" />
        </div>
        <Button type="submit" variant="outline">
          주간 조회
        </Button>
      </Form>
    </div>
  );
}
