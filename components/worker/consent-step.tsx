import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { getActiveConsentTemplate, hasConsent } from "@/lib/submission/consent";
import { cn } from "@/lib/utils";

import { ConsentForm } from "./consent-form";
import { WORKER_NOTICES } from "./notices";

/** 이미 동의했으면 안내만, 아니면 활성 동의서를 읽어 폼에 넘긴다. 저장한 서명은 되돌려 주지 않는다. */
export async function ConsentStep({ token, shiftId }: { token: string; shiftId: string }) {
  const loaded = await Promise.all([hasConsent(shiftId), getActiveConsentTemplate()]).catch(
    (error: unknown) => {
      console.error("동의 화면 준비 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
      return null;
    },
  );
  const [consented, template] = loaded ?? [false, null];

  if (consented) {
    return (
      <>
        <p>개인정보 동의를 마쳤습니다. 다시 동의하려면 인적사항을 다시 제출해 주세요.</p>
        <div className="grid grid-cols-[auto_1fr] gap-3">
          <Link
            href={`/w/${token}/info`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-5")}
          >
            이전
          </Link>
          <Link href={`/w/${token}/contract`} className={cn(buttonVariants({ size: "lg" }), "h-11")}>
            근로계약서로 이동
          </Link>
        </div>
      </>
    );
  }
  if (!template) return <p role="alert">{WORKER_NOTICES.error}</p>;

  // 근무 건이나 동의서가 바뀌면 체크와 서명을 비운다.
  return <ConsentForm key={`${shiftId}:${template.id}`} token={token} template={template} />;
}
