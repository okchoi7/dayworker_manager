"use client";

import { useActionState } from "react";

import { startSubmission } from "@/app/w/[token]/actions";
import { Button } from "@/components/ui/button";

export function StartButton({ token }: { token: string }) {
  const [result, action, isPending] = useActionState(startSubmission.bind(null, token), null);

  return (
    <form action={action} className="flex flex-col gap-2">
      <Button type="submit" size="lg" className="w-full" disabled={isPending}>
        {isPending ? "시작하는 중..." : "신청 시작"}
      </Button>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {result.error.message}
        </p>
      )}
    </form>
  );
}
