"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { createEvent, updateEvent } from "@/app/(staff)/events/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { eventSchema, type EventInput } from "@/lib/validation/event";

export type EventFormValues = {
  name: string;
  eventDate: string;
  workPlace: string;
  workTask: string;
  /** 빈 문자열은 미입력 */
  expectedHeadcount: string;
};

type FieldName = keyof EventFormValues;

const FIELDS: readonly {
  name: FieldName;
  label: string;
  type?: "date";
  inputMode?: "numeric";
  /** 제출한 근무자가 있으면 바꿀 수 없는 항목 */
  lockable?: boolean;
}[] = [
  { name: "name", label: "행사명" },
  { name: "eventDate", label: "행사일", type: "date", lockable: true },
  { name: "workPlace", label: "근무장소", lockable: true },
  { name: "workTask", label: "업무", lockable: true },
  { name: "expectedHeadcount", label: "예상 인원(선택)", inputMode: "numeric" },
];

export function EventForm({
  eventId,
  updatedAt,
  defaults,
  locked = false,
}: {
  /** 없으면 등록 */
  eventId?: string;
  /** 수정할 때 화면에서 본 값 */
  updatedAt?: string;
  defaults: EventFormValues;
  locked?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof eventSchema>, unknown, EventInput>({
    resolver: zodResolver(eventSchema),
    defaultValues: defaults,
    // 저장된 값이 바뀌면 입력란을 새 값으로 맞춘다. 폼을 다시 만들지 않아 충돌 안내는 남는다.
    values: defaults,
  });

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 지난 오류 메시지를 지운다.
  useLayoutEffect(() => () => setError(null), []);

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const result = eventId
        ? await updateEvent({ id: eventId, updatedAt, ...values })
        : await createEvent(values);
      if (result.ok) {
        // 등록 폼은 다음 방문을 위해 비운다.
        if (!eventId) reset(defaults);
        router.push("/events");
        return;
      }
      for (const { name } of FIELDS) {
        const message = result.error.fieldErrors?.[name]?.[0];
        if (message) setFieldError(name, { message });
      }
      setError(result.error.message);
    } catch {
      setError("요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-lg gap-4">
      {locked && (
        <p className="rounded-lg border bg-muted/50 p-3 text-sm">
          제출한 근무자가 있어 행사일, 근무장소, 업무는 변경할 수 없습니다.
        </p>
      )}
      {FIELDS.map((field) => {
        const id = `event-${field.name}`;
        const message = errors[field.name]?.message;
        const readOnly = locked && field.lockable;
        return (
          <div key={field.name} className="grid gap-2">
            <Label htmlFor={id}>{field.label}</Label>
            {/* disabled는 값이 제출에서 빠지므로 readOnly를 쓴다. */}
            <Input
              id={id}
              type={field.type ?? "text"}
              inputMode={field.inputMode}
              autoComplete="off"
              readOnly={readOnly}
              className={readOnly ? "bg-muted text-muted-foreground" : undefined}
              aria-invalid={message ? true : undefined}
              aria-describedby={message ? `${id}-error` : undefined}
              {...register(field.name)}
            />
            {message && (
              <p id={`${id}-error`} className="text-sm text-destructive">
                {message}
              </p>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "저장 중..." : eventId ? "저장" : "행사 등록"}
        </Button>
        <Link href="/events" className={buttonVariants({ variant: "outline" })}>
          취소
        </Link>
      </div>
    </form>
  );
}
