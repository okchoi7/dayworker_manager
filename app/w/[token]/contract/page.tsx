import { ContractStep } from "@/components/worker/contract-step";
import { StepGate } from "@/components/worker/step-gate";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">근로계약서 서명</h1>
      <StepGate params={params} step="contract">
        {/* 근무 건과 동의가 없으면 StepGate 가 앞 단계로 보내므로 shiftId 는 항상 있다. */}
        {({ token, eventId, shiftId }) =>
          shiftId && <ContractStep token={token} eventId={eventId} shiftId={shiftId} />
        }
      </StepGate>
    </>
  );
}
