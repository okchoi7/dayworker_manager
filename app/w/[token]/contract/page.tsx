import { StepGate } from "@/components/worker/step-gate";

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <h1 className="text-xl font-bold">근로계약서 서명</h1>
      <StepGate params={params} step="contract" />
    </>
  );
}
