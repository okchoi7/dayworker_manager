"use client";

import { useState, useTransition } from "react";

import { updateStaffUser } from "@/app/(staff)/admin/users/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/domain/roles";
import type { StaffUser } from "@/lib/users/service";
import { RoleSelect } from "./role-select";

function UserRow({ user, isSelf }: { user: StaffUser; isSelf: boolean }) {
  /** 저장 전 선택값. null이면 서버의 현재 역할 */
  const [draft, setDraft] = useState<Role | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const role = draft ?? user.role;
  const canSave = !isSelf && (role !== user.role || user.needsSync);
  const toggleLabel = user.isActive ? "비활성화" : "재활성화";

  function save(next: { role: Role; isActive: boolean }, success: string) {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await updateStaffUser({ userId: user.userId, name: user.name, ...next });
        if (result.ok) {
          setDraft(null);
          setMessage({ ok: true, text: success });
        } else {
          setMessage({ ok: false, text: result.error.message });
        }
      } catch {
        setMessage({ ok: false, text: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." });
      }
      setConfirming(false);
    });
  }

  return (
    <tr className="border-b align-top last:border-0">
      <th scope="row" className="whitespace-nowrap px-3 py-3 text-left font-medium">
        {user.name}
        {isSelf && (
          <Badge variant="outline" className="ml-2">
            본인
          </Badge>
        )}
      </th>
      <td className="px-3 py-3 text-muted-foreground">{user.email ?? "계정 없음"}</td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <RoleSelect
            aria-label={`${user.name} 역할`}
            value={role}
            disabled={isSelf || isPending}
            onChange={(e) => {
              setDraft(e.target.value as Role);
              setMessage(null);
            }}
          />
          {canSave && (
            <Button
              size="sm"
              disabled={isPending}
              onClick={() => save({ role, isActive: user.isActive }, "저장했습니다.")}
            >
              저장
            </Button>
          )}
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-3">
        <div className="flex gap-1">
          <Badge variant={user.isActive ? "secondary" : "destructive"}>
            {user.isActive ? "활성" : "비활성"}
          </Badge>
          {user.needsSync && <Badge variant="destructive">동기화 필요</Badge>}
        </div>
      </td>
      <td className="px-3 py-2">
        {!isSelf &&
          (confirming ? (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span>{toggleLabel}할까요?</span>
              <Button
                size="sm"
                variant={user.isActive ? "destructive" : "default"}
                disabled={isPending}
                onClick={() =>
                  save(
                    { role: user.role, isActive: !user.isActive },
                    `${toggleLabel}했습니다.`,
                  )
                }
              >
                확인
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={isPending}
                onClick={() => setConfirming(false)}
              >
                취소
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => {
                setConfirming(true);
                setMessage(null);
              }}
            >
              {toggleLabel}
            </Button>
          ))}
        {message && (
          <p role="status" className={message.ok ? "mt-1" : "mt-1 text-destructive"}>
            {message.text}
          </p>
        )}
      </td>
    </tr>
  );
}

export function UserTable({
  users,
  currentUserId,
}: {
  users: StaffUser[];
  currentUserId: string;
}) {
  if (users.length === 0) {
    return <p className="text-sm text-muted-foreground">등록된 사용자가 없습니다.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">직원 계정 목록</caption>
        <thead className="border-b bg-muted/50 text-left">
          <tr>
            {["이름", "이메일", "역할", "상태", "관리"].map((label) => (
              <th key={label} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <UserRow key={user.userId} user={user} isSelf={user.userId === currentUserId} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
