import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { buildContractDraft } from "@/lib/submission/contract";
import { cn } from "@/lib/utils";

import { ContractForm } from "./contract-form";
import { WORKER_NOTICES } from "./notices";

/** 서버가 만든 계약서를 폼에 넘긴다. 근무 건이 그사이 교체됐으면 처음부터 다시 안내한다. */
export async function ContractStep({
  token,
  eventId,
  shiftId,
}: {
  token: string;
  eventId: string;
  shiftId: string;
}) {
  const draft = await buildContractDraft({ eventId, shiftId }).catch((error: unknown) => {
    console.error("계약서 준비 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
    return undefined;
  });

  if (draft === undefined) return <p role="alert">{WORKER_NOTICES.error}</p>;
  if (!draft) {
    return (
      <>
        <p role="alert">{WORKER_NOTICES.expired}</p>
        <Link href={`/w/${token}`} className={cn(buttonVariants({ size: "lg" }), "w-full")}>
          처음으로
        </Link>
      </>
    );
  }

  const { templateId, body, bodyHash } = draft;
  // 근무 건이나 본문이 바뀌면 서명을 비운다.
  return (
    <ContractForm
      key={`${shiftId}:${bodyHash}`}
      token={token}
      templateId={templateId}
      body={body}
      bodyHash={bodyHash}
    />
  );
}
