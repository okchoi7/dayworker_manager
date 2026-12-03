import { StepGate } from "@/components/worker/step-gate";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">개인정보 수집·이용 동의</h1>
      <StepGate params={params} step="consent" />
    </>
  );
}
