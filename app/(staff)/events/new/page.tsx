import { connection } from "next/server";

import { Forbidden } from "@/components/auth/forbidden";
import { EventForm } from "@/components/staff/events/event-form";
import { requireRole } from "@/lib/auth/guards";
import { todayInSeoul } from "@/lib/codes/rates";
import { DEFAULT_WORK_PLACE, DEFAULT_WORK_TASK } from "@/lib/validation/event";

export default async function Page() {
  const session = await requireRole("admin", "banquet");
  if (!session) return <Forbidden />;

  // 현재 시각은 요청 시점에만 읽는다(cacheComponents).
  await connection();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">행사 등록</h1>
      <EventForm
        defaults={{
          name: "",
          eventDate: todayInSeoul(),
          workPlace: DEFAULT_WORK_PLACE,
          workTask: DEFAULT_WORK_TASK,
          expectedHeadcount: "",
        }}
      />
    </div>
  );
}
