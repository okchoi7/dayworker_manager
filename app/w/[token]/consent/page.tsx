import { ConsentStep } from "@/components/worker/consent-step";
import { StepGate } from "@/components/worker/step-gate";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">개인정보 수집·이용 동의</h1>
      <StepGate params={params} step="consent">
        {/* 근무 건이 없으면 StepGate 가 입력 단계로 보내므로 shiftId 는 항상 있다. */}
        {({ token, shiftId }) => shiftId && <ConsentStep token={token} shiftId={shiftId} />}
      </StepGate>
    </>
  );
}
