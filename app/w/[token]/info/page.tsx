import { StepGate } from "@/components/worker/step-gate";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">인적사항 입력</h1>
      <StepGate params={params} step="info" />
    </>
  );
}
