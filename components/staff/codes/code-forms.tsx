"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, type FieldValues } from "react-hook-form";
import type { z } from "zod";

import {
  createBank,
  createHoliday,
  createInsuranceRate,
  createWageRate,
  updateEmployerInfo,
  updatePaymentMemo,
} from "@/app/(staff)/admin/codes/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/actions/result";
import {
  createBankSchema,
  employerInfoSchema,
  holidaySchema,
  insuranceRateSchema,
  paymentMemoSchema,
  wageRateSchema,
  type EmployerInfoInput,
} from "@/lib/validation/code";

type Field = {
  name: string;
  label: string;
  type?: "text" | "date" | "number";
  step?: string;
  inputMode?: "numeric" | "decimal";
};

type CodeFormProps = {
  /** 입력 id 접두사 (페이지 안에서 고유) */
  idPrefix: string;
  schema: z.ZodType<FieldValues, FieldValues>;
  action: (input: unknown) => Promise<ActionResult>;
  fields: readonly Field[];
  defaults: Record<string, string>;
  submitLabel: string;
  successMessage: string;
  /** 등록 폼은 성공 후 비우고, 설정 폼은 입력값을 유지한다. */
  resetOnSuccess?: boolean;
};

function CodeForm({
  idPrefix,
  schema,
  action,
  fields,
  defaults,
  submitLabel,
  successMessage,
  resetOnSuccess,
}: CodeFormProps) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FieldValues, unknown, FieldValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });

  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      const result = await action(values);
      if (result.ok) {
        if (resetOnSuccess) reset(defaults);
        setMessage({ ok: true, text: successMessage });
        return;
      }
      for (const { name } of fields) {
        const text = result.error.fieldErrors?.[name]?.[0];
        if (text) setError(name, { message: text });
      }
      setMessage({ ok: false, text: result.error.message });
    } catch {
      setMessage({ ok: false, text: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      <div className="flex flex-wrap items-start gap-3">
        {fields.map((field) => {
          const id = `${idPrefix}-${field.name}`;
          const error = errors[field.name]?.message;
          return (
            <div key={field.name} className="grid min-w-40 flex-1 content-start gap-2">
              <Label htmlFor={id}>{field.label}</Label>
              <Input
                id={id}
                type={field.type ?? "text"}
                step={field.step}
                inputMode={field.inputMode}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                {...register(field.name)}
              />
              {typeof error === "string" && (
                <p id={`${id}-error`} className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "저장 중..." : submitLabel}
        </Button>
        {message && (
          <p role="status" className={message.ok ? "text-sm" : "text-sm text-destructive"}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}

export function WageRateForm() {
  return (
    <CodeForm
      idPrefix="wage"
      schema={wageRateSchema}
      action={createWageRate}
      fields={[
        { name: "effectiveFrom", label: "적용 시작일", type: "date" },
        { name: "hourlyWage", label: "시급(원)", type: "number", step: "1", inputMode: "numeric" },
      ]}
      defaults={{ effectiveFrom: "", hourlyWage: "" }}
      submitLabel="시급 등록"
      successMessage="시급을 등록했습니다."
      resetOnSuccess
    />
  );
}

export function InsuranceRateForm() {
  return (
    <CodeForm
      idPrefix="insurance"
      schema={insuranceRateSchema}
      action={createInsuranceRate}
      fields={[
        { name: "effectiveFrom", label: "적용 시작일", type: "date" },
        { name: "ratePercent", label: "요율(%)", type: "number", step: "0.001", inputMode: "decimal" },
      ]}
      defaults={{ effectiveFrom: "", ratePercent: "" }}
      submitLabel="요율 등록"
      successMessage="요율을 등록했습니다."
      resetOnSuccess
    />
  );
}

export function BankCreateForm() {
  return (
    <CodeForm
      idPrefix="bank"
      schema={createBankSchema}
      action={createBank}
      fields={[
        { name: "code", label: "은행 코드(3자리)", inputMode: "numeric" },
        { name: "name", label: "은행명" },
      ]}
      defaults={{ code: "", name: "" }}
      submitLabel="은행 등록"
      successMessage="은행을 등록했습니다."
      resetOnSuccess
    />
  );
}

export function HolidayForm() {
  return (
    <CodeForm
      idPrefix="holiday"
      schema={holidaySchema}
      action={createHoliday}
      fields={[
        { name: "holidayDate", label: "날짜", type: "date" },
        { name: "name", label: "공휴일 이름" },
      ]}
      defaults={{ holidayDate: "", name: "" }}
      submitLabel="공휴일 등록"
      successMessage="공휴일을 등록했습니다."
      resetOnSuccess
    />
  );
}

export function EmployerInfoForm({ value }: { value: EmployerInfoInput }) {
  return (
    <CodeForm
      idPrefix="employer"
      schema={employerInfoSchema}
      action={updateEmployerInfo}
      fields={[
        { name: "name", label: "회사명" },
        { name: "representative", label: "대표자" },
        { name: "address", label: "주소" },
      ]}
      defaults={value}
      submitLabel="사업주 정보 저장"
      successMessage="사업주 정보를 저장했습니다."
    />
  );
}

export function PaymentMemoForm({ memo }: { memo: string }) {
  return (
    <CodeForm
      idPrefix="payment"
      schema={paymentMemoSchema}
      action={updatePaymentMemo}
      fields={[{ name: "memo", label: "입금계좌표시내용(20자 이하)" }]}
      defaults={{ memo }}
      submitLabel="표시내용 저장"
      successMessage="입금계좌표시내용을 저장했습니다."
    />
  );
}
