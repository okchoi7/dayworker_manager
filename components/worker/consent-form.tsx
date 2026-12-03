"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { submitConsent } from "@/app/w/[token]/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { ConsentTemplate } from "@/lib/submission/consent";
import { cn } from "@/lib/utils";

import { SignatureField, type SignatureHandle } from "./signature-pad";

type Errors = { itemResults?: string; signature?: string; form?: string };

const subscribe = () => () => {};

export function ConsentForm({ token, template }: { token: string; template: ConsentTemplate }) {
  const router = useRouter();
  const signature = useRef<SignatureHandle>(null);
  const [agreed, setAgreed] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  // 스크립트가 준비되기 전에는 버튼을 막는다.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 지난 오류 메시지를 지운다.
  useLayoutEffect(() => () => setErrors({}), []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const image = signature.current?.toDataURL() ?? null;
    const missing = template.items.some((item) => item.required && !agreed[item.key]);
    if (missing || !image) {
      setErrors({
        itemResults: missing ? "필수 항목에 모두 동의해야 진행할 수 있습니다." : undefined,
        signature: image ? undefined : "서명을 입력해 주세요.",
      });
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const result = await submitConsent(token, {
        templateId: template.id,
        itemResults: Object.fromEntries(
          template.items.map((item) => [item.key, agreed[item.key] === true]),
        ),
        signature: image,
      });
      if (result.ok) {
        router.push(`/w/${token}/contract`);
        return;
      }
      const fields = result.error.fieldErrors;
      setErrors({
        itemResults: fields?.itemResults?.[0],
        signature: fields?.signature?.[0],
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
      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{template.body}</p>

      <fieldset className="grid gap-3" aria-describedby={errors.itemResults && "consent-items-error"}>
        <legend className="mb-3 font-medium">항목별 동의</legend>
        {template.items.map((item) => (
          <Label
            key={item.key}
            className="items-start gap-3 rounded-md border border-input p-3 leading-normal"
          >
            <Checkbox
              className="mt-0.5 size-5"
              checked={agreed[item.key] === true}
              aria-invalid={Boolean(errors.itemResults) && item.required && !agreed[item.key]}
              onCheckedChange={(checked) =>
                setAgreed((current) => ({ ...current, [item.key]: checked }))
              }
            />
            <span className="grid min-w-0 gap-1">
              <span>
                {item.label} {item.required ? "(필수)" : "(선택)"}
              </span>
              <span className="font-normal break-words text-muted-foreground">{item.text}</span>
            </span>
          </Label>
        ))}
        {errors.itemResults && (
          <p id="consent-items-error" role="alert" className="text-sm text-destructive">
            {errors.itemResults}
          </p>
        )}
      </fieldset>

      <div className="grid gap-2">
        <p id="consent-signature-label" className="font-medium">
          서명
        </p>
        <SignatureField
          ref={signature}
          labelledBy="consent-signature-label"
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
          href={`/w/${token}/info`}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-5")}
        >
          이전
        </Link>
        <Button type="submit" size="lg" className="h-11" disabled={!ready || pending}>
          {pending ? "저장하는 중..." : "다음 및 근로계약서 생성"}
        </Button>
      </div>
    </form>
  );
}
