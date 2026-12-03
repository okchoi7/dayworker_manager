import { DoneStep } from "@/components/worker/done-step";
import { StepGate } from "@/components/worker/step-gate";

// 서명을 마친 사람에게 다시 신청하라고 안내하지 않는다.
const NOTICES = {
  expired:
    "계약서를 볼 수 있는 시간이 지났거나 이미 닫았습니다. 서명까지 마친 신청은 그대로 접수되어 있습니다.",
};

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">제출 완료</h1>
      <StepGate params={params} step="done" notices={NOTICES}>
        {/* 근무 건이 없으면 StepGate 가 앞 단계로 보내므로 shiftId 는 항상 있다. */}
        {({ token, eventId, shiftId }) =>
          shiftId && <DoneStep token={token} eventId={eventId} shiftId={shiftId} />
        }
      </StepGate>
    </>
  );
}
