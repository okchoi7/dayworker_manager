import { InfoStep } from "@/components/worker/info-step";
import { StepGate } from "@/components/worker/step-gate";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">인적사항 입력</h1>
      <StepGate params={params} step="info">
        {/* sid 를 key 로 두어 같은 세션의 뒤로 가기는 입력값을 유지하고, 새 세션(다음 사람)은 비운다. */}
        {({ token, sid }) => <InfoStep key={sid} token={token} />}
      </StepGate>
    </>
  );
}
