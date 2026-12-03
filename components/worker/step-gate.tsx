import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { requireSubmitSession, type StepAccess } from "@/lib/submission/session";
import type { SubmitStep } from "@/lib/submission/steps";
import { cn } from "@/lib/utils";

import { WORKER_NOTICES } from "./notices";

type Granted = Extract<StepAccess, { ok: true }> & { token: string };

type Props = {
  params: Promise<{ token: string }>;
  step: SubmitStep;
  /** 이 단계에서만 다르게 쓸 접근 불가 안내 */
  notices?: Partial<typeof WORKER_NOTICES>;
  /** 함수를 주면 확인한 세션 정보를 받는다(서버에서만 호출된다). */
  children?: React.ReactNode | ((access: Granted) => React.ReactNode);
};

/** 제출 세션이 있고 이 단계에 들어올 수 있을 때만 children 을 보여 준다. */
export function StepGate(props: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">확인하는 중...</p>}>
      <Gate {...props} />
    </Suspense>
  );
}

async function Gate({ params, step, notices, children }: Props) {
  const { token } = await params;
  await connection(); // 세션과 행사 상태는 요청마다 확인한다.

  const access = await requireSubmitSession(token, step).catch((error: unknown) => {
    unstable_rethrow(error); // 단계 redirect 는 그대로 통과시킨다.
    console.error("제출 세션 확인 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
    return null;
  });

  if (access?.ok) {
    return typeof children === "function" ? children({ ...access, token }) : (children ?? null);
  }

  const reason = access?.reason ?? "error";
  return (
    <>
      <p role="alert">{notices?.[reason] ?? WORKER_NOTICES[reason]}</p>
      {reason === "expired" && (
        <Link href={`/w/${token}`} className={cn(buttonVariants({ size: "lg" }), "w-full")}>
          처음으로
        </Link>
      )}
    </>
  );
}
