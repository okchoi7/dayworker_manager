import { notFound } from "next/navigation";

import { Forbidden } from "@/components/auth/forbidden";
import { EventForm } from "@/components/staff/events/event-form";
import { requireRole } from "@/lib/auth/guards";
import { countSubmissions, getEvent } from "@/lib/events/queries";
import { createClient } from "@/lib/supabase/server";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole("admin", "banquet");
  if (!session) return <Forbidden />;

  const { id } = await params;
  const client = await createClient();
  // undefined는 조회 실패, null은 없는 행사
  const event = await getEvent(client, id).catch(() => undefined);
  if (event === null) notFound();
  const submissions = event ? await countSubmissions(client, event.id).catch(() => null) : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">행사 수정</h1>
      {event && submissions !== null ? (
        <EventForm
          // 저장된 값이 바뀌면 폼을 새 값으로 다시 만든다.
          key={`${event.id}:${event.updated_at}`}
          eventId={event.id}
          locked={submissions > 0}
          defaults={{
            name: event.name,
            eventDate: event.event_date,
            workPlace: event.work_place,
            workTask: event.work_task,
            expectedHeadcount: event.expected_headcount?.toString() ?? "",
          }}
        />
      ) : (
        <p role="alert" className="text-sm text-destructive">
          행사를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}
