"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { submitWorkerInfo } from "@/app/w/[token]/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BankOption } from "@/lib/submission/banks";
import { formatPhone, formatRrn, HALF_HOUR_OPTIONS } from "@/lib/submission/format";
import { workerInputSchema, type WorkerInput } from "@/lib/validation/worker-input";

type Values = z.input<typeof workerInputSchema>;
type FieldName = keyof Values;

const EMPTY: Values = {
  name: "",
  phone: "",
  rrn: "",
  plannedStart: "",
  plannedEnd: "",
  bankId: "",
  accountNumber: "",
};

// 터치하기 쉬운 높이. 글자는 16px 이상이어야 iOS 가 입력 중 화면을 확대하지 않는다.
const CONTROL = "h-11 text-base md:text-base";
const SELECT = `${CONTROL} w-full rounded-md border border-input bg-background px-2.5 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive`;

const subscribe = () => () => {};

export function WorkerInfoForm({
  token,
  workDate,
  banks,
}: {
  token: string;
  /** 행사일 YYYY-MM-DD. 표시만 하며 저장 값은 서버가 정한다. */
  workDate: string;
  banks: BankOption[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // 스크립트가 준비되기 전에 누르면 브라우저가 폼을 그대로 전송하므로 그동안 버튼을 막는다.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, WorkerInput>({
    resolver: zodResolver(workerInputSchema),
    defaultValues: EMPTY,
  });

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 지난 오류 메시지를 지운다.
  useLayoutEffect(() => () => setError(null), []);

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const result = await submitWorkerInfo(token, values);
      if (result.ok) {
        router.push(`/w/${token}/consent`);
        return;
      }
      for (const name of Object.keys(EMPTY) as FieldName[]) {
        const message = result.error.fieldErrors?.[name]?.[0];
        if (message) setFieldError(name, { message });
      }
      setError(result.error.message);
    } catch {
      setError("요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    }
  });

  /** 입력하는 동안 형식을 맞춘 뒤 폼 값으로 넘긴다. */
  function formatted(name: "phone" | "rrn", format: (value: string) => string) {
    const field = register(name);
    return {
      ...field,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        event.target.value = format(event.target.value);
        return field.onChange(event);
      },
    };
  }

  function control(name: FieldName) {
    const invalid = errors[name] ? true : undefined;
    return {
      id: `worker-${name}`,
      "aria-invalid": invalid,
      "aria-describedby": invalid && `worker-${name}-error`,
    } as const;
  }

  function field(name: FieldName, label: string, children: React.ReactNode) {
    const message = errors[name]?.message;
    return (
      <div className="grid min-w-0 content-start gap-2">
        <Label htmlFor={`worker-${name}`}>{label}</Label>
        {children}
        {message && (
          <p id={`worker-${name}-error`} className="text-sm text-destructive">
            {message}
          </p>
        )}
      </div>
    );
  }

  function timeSelect(name: "plannedStart" | "plannedEnd") {
    return (
      <select {...control(name)} className={SELECT} {...register(name)}>
        <option value="">선택</option>
        {HALF_HOUR_OPTIONS.map((time) => (
          <option key={time} value={time}>
            {time}
          </option>
        ))}
      </select>
    );
  }

  return (
    // method="post": 어떤 경우에도 입력값이 주소(쿼리 문자열)에 실리지 않게 한다.
    <form method="post" onSubmit={onSubmit} noValidate autoComplete="off" className="grid gap-4">
      {field(
        "name",
        "이름",
        <Input {...control("name")} className={CONTROL} autoComplete="off" {...register("name")} />,
      )}
      {field(
        "phone",
        "연락처",
        <Input
          {...control("phone")}
          className={CONTROL}
          inputMode="numeric"
          autoComplete="off"
          placeholder="010-0000-0000"
          {...formatted("phone", formatPhone)}
        />,
      )}
      {field(
        "rrn",
        "주민등록번호",
        <Input
          {...control("rrn")}
          className={CONTROL}
          inputMode="numeric"
          autoComplete="off"
          placeholder="000000-0000000"
          {...formatted("rrn", formatRrn)}
        />,
      )}
      <div className="grid gap-2">
        <Label htmlFor="worker-workDate">근무일자</Label>
        <Input
          id="worker-workDate"
          className={`${CONTROL} bg-muted text-muted-foreground`}
          value={workDate.replaceAll("-", "/")}
          readOnly
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {field("plannedStart", "시작시간", timeSelect("plannedStart"))}
        {field("plannedEnd", "종료시간", timeSelect("plannedEnd"))}
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">
        종료시간이 시작시간보다 이르면 다음 날로 처리합니다.
      </p>
      {field(
        "bankId",
        "은행",
        <select {...control("bankId")} className={SELECT} {...register("bankId")}>
          <option value="">선택</option>
          {banks.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.name}
            </option>
          ))}
        </select>,
      )}
      {field(
        "accountNumber",
        "계좌번호 (본인 명의)",
        <Input
          {...control("accountNumber")}
          className={CONTROL}
          inputMode="numeric"
          autoComplete="off"
          {...register("accountNumber")}
        />,
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="h-11 w-full" disabled={!ready || isSubmitting}>
        {isSubmitting ? "저장하는 중..." : "다음"}
      </Button>
    </form>
  );
}
