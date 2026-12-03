import { findEventByToken } from "@/lib/events/public";
import { listActiveBanks } from "@/lib/submission/banks";

import { WorkerInfoForm } from "./info-form";
import { WORKER_NOTICES } from "./notices";

/** 입력 화면에 필요한 값(행사일, 은행 목록)을 읽어 폼에 넘긴다. 저장한 개인정보는 되돌려 주지 않는다. */
export async function InfoStep({ token }: { token: string }) {
  const loaded = await Promise.all([findEventByToken(token), listActiveBanks()]).catch(
    (error: unknown) => {
      console.error("입력 화면 준비 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
      return null;
    },
  );
  const [event, banks] = loaded ?? [null, []];
  if (!event || banks.length === 0) return <p role="alert">{WORKER_NOTICES.error}</p>;

  return <WorkerInfoForm token={token} workDate={event.eventDate} banks={banks} />;
}
