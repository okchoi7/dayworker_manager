"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { submitContract } from "@/app/w/[token]/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { SignatureField, type SignatureHandle } from "./signature-pad";

type Errors = { signature?: string; form?: string };

const subscribe = () => () => {};

export function ContractForm({
  token,
  templateId,
  body,
  bodyHash,
}: {
  token: string;
  templateId: string;
  body: string;
  /** 보여 준 본문의 해시. 서버가 지금 만든 본문과 비교한다. */
  bodyHash: string;
}) {
  const router = useRouter();
  const signature = useRef<SignatureHandle>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  // 스크립트가 준비되기 전에는 버튼을 막는다.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 지난 오류 메시지를 지운다.
  useLayoutEffect(() => () => setErrors({}), []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const image = signature.current?.toDataURL() ?? null;
    if (!image) {
      setErrors({ signature: "서명을 입력해 주세요." });
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const result = await submitContract(token, { templateId, bodyHash, signature: image });
      if (result.ok) {
        router.push(`/w/${token}/done`);
        return;
      }
      setErrors({
        signature: result.error.fieldErrors?.signature?.[0],
        form: result.error.message,
      });
    } catch {
      setErrors({ form: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-6">
      <article className="rounded-md border border-input p-3 text-sm leading-relaxed break-words whitespace-pre-wrap">
        {body}
      </article>

      <div className="grid gap-2">
        <p id="contract-signature-label" className="font-medium">
          서명
        </p>
        <p className="text-sm text-muted-foreground">
          본 양식 제출 시 사업주와 계약을 체결한 것으로 간주합니다.
        </p>
        <SignatureField
          ref={signature}
          labelledBy="contract-signature-label"
          invalid={Boolean(errors.signature)}
        />
        {errors.signature && (
          <p role="alert" className="text-sm text-destructive">
            {errors.signature}
          </p>
        )}
      </div>

      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
      <div className="grid grid-cols-[auto_1fr] gap-3">
        <Link
          href={`/w/${token}/consent`}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-5")}
        >
          이전
        </Link>
        <Button type="submit" size="lg" className="h-11" disabled={!ready || pending}>
          {pending ? "저장하는 중..." : "서명 후 저장 완료"}
        </Button>
      </div>
    </form>
  );
}
