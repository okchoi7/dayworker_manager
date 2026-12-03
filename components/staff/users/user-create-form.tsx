"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { createStaffUser } from "@/app/(staff)/admin/users/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createUserSchema } from "@/lib/validation/user";
import { RoleSelect } from "./role-select";

type FormValues = z.input<typeof createUserSchema>;

const FIELDS = ["name", "email", "role", "password"] as const;
const DEFAULTS: FormValues = { name: "", email: "", role: "banquet", password: "" };

export function UserCreateForm() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues, unknown, z.output<typeof createUserSchema>>({
    resolver: zodResolver(createUserSchema),
    defaultValues: DEFAULTS,
  });

  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      const result = await createStaffUser(values);
      if (result.ok) {
        reset(DEFAULTS);
        setMessage({ ok: true, text: `${values.name} 계정을 등록했습니다.` });
        return;
      }
      for (const field of FIELDS) {
        const text = result.error.fieldErrors?.[field]?.[0];
        if (text) setError(field, { message: text });
      }
      setMessage({ ok: false, text: result.error.message });
    } catch {
      setMessage({ ok: false, text: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." });
    }
  });

  const fieldProps = (field: (typeof FIELDS)[number]) => ({
    id: `user-${field}`,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `user-${field}-error` : undefined,
    ...register(field),
  });
  const fieldError = (field: (typeof FIELDS)[number]) =>
    errors[field] && (
      <p id={`user-${field}-error`} className="text-sm text-destructive">
        {errors[field].message}
      </p>
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>사용자 등록</CardTitle>
        <CardDescription>
          임시 비밀번호를 정해 등록한 뒤 본인에게 직접 전달해 주세요.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="grid content-start gap-2">
              <Label htmlFor="user-name">이름</Label>
              <Input autoComplete="off" {...fieldProps("name")} />
              {fieldError("name")}
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor="user-email">이메일</Label>
              <Input type="email" autoComplete="off" {...fieldProps("email")} />
              {fieldError("email")}
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor="user-role">역할</Label>
              <RoleSelect {...fieldProps("role")} />
              {fieldError("role")}
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor="user-password">임시 비밀번호</Label>
              <Input type="password" autoComplete="new-password" {...fieldProps("password")} />
              {fieldError("password")}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "등록 중..." : "등록"}
            </Button>
            {message && (
              <p role="status" className={message.ok ? "text-sm" : "text-sm text-destructive"}>
                {message.text}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
