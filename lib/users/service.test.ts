import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/types/database";
import { createUser, listStaffUsers, updateUser } from "./service";

const ACTOR = "actor-id";
const input = { name: "홍길동", email: "a@example.com", role: "hr" as const, password: "temp-pass-1" };
const change = { userId: "u1", name: "홍길동", role: "finance" as const, isActive: true };

function fakeClient() {
  const admin = {
    createUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } }, error: null }),
    deleteUser: vi.fn().mockResolvedValue({ error: null }),
    updateUserById: vi.fn().mockResolvedValue({ error: null }),
    listUsers: vi.fn(),
  };
  const rpc = vi.fn().mockResolvedValue({ error: null });
  const order = vi.fn();
  const from = vi.fn(() => ({ select: () => ({ order }) }));
  const client = { auth: { admin }, rpc, from } as unknown as SupabaseClient<Database>;
  return { client, admin, rpc, order };
}

describe("createUser", () => {
  it("계정과 프로필을 만들고 역할을 app_metadata에 넣는다", async () => {
    const { client, admin, rpc } = fakeClient();
    expect(await createUser(client, ACTOR, input)).toEqual({ ok: true, data: { userId: "u1" } });
    expect(admin.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email_confirm: true, app_metadata: { role: "hr" } }),
    );
    expect(rpc).toHaveBeenCalledWith("admin_create_profile", {
      p_actor: ACTOR,
      p_user_id: "u1",
      p_name: "홍길동",
      p_role: "hr",
    });
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it("중복 이메일은 CONFLICT이며 프로필을 만들지 않는다", async () => {
    const { client, admin, rpc } = fakeClient();
    admin.createUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists" } });
    const result = await createUser(client, ACTOR, input);
    expect(result).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(rpc).not.toHaveBeenCalled();
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it("프로필 생성 실패 시 계정을 삭제한다", async () => {
    const { client, admin, rpc } = fakeClient();
    rpc.mockResolvedValue({ error: { message: "ACTOR_NOT_ADMIN" } });
    const result = await createUser(client, ACTOR, input);
    expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(admin.deleteUser).toHaveBeenCalledWith("u1");
  });

  it("삭제까지 실패하면 계정이 남았음을 알리고, 응답에 비밀번호를 담지 않는다", async () => {
    const { client, admin, rpc } = fakeClient();
    rpc.mockResolvedValue({ error: { message: "boom" } });
    admin.deleteUser.mockResolvedValue({ error: { message: "x" } });
    const result = await createUser(client, ACTOR, input);
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).toContain("남았습니다");
    expect(JSON.stringify(result)).not.toContain(input.password);
  });
});

describe("updateUser", () => {
  it("프로필 변경 후 app_metadata를 동기화한다", async () => {
    const { client, admin } = fakeClient();
    expect(await updateUser(client, ACTOR, change)).toMatchObject({ ok: true });
    expect(admin.updateUserById).toHaveBeenCalledWith("u1", { app_metadata: { role: "finance" } });
  });

  it.each([
    ["LAST_ADMIN", "CONFLICT"],
    ["SELF_CHANGE", "CONFLICT"],
    ["USER_NOT_FOUND", "NOT_FOUND"],
    ["ACTOR_NOT_ADMIN", "FORBIDDEN"],
    ["알 수 없는 오류", "INTERNAL"],
  ])("DB 오류 %s -> %s, 동기화하지 않는다", async (message, code) => {
    const { client, admin, rpc } = fakeClient();
    rpc.mockResolvedValue({ error: { message } });
    expect(await updateUser(client, ACTOR, change)).toMatchObject({ ok: false, error: { code } });
    expect(admin.updateUserById).not.toHaveBeenCalled();
  });

  it("동기화 실패는 재저장 안내", async () => {
    const { client, admin } = fakeClient();
    admin.updateUserById.mockResolvedValue({ error: { message: "x" } });
    const result = await updateUser(client, ACTOR, change);
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).toContain("다시 저장");
  });
});

describe("listStaffUsers", () => {
  it("이메일을 합치고 역할 불일치와 계정 없음을 표시한다", async () => {
    const { client, admin, order } = fakeClient();
    order.mockResolvedValue({
      data: [
        { user_id: "a", name: "가", role: "admin", is_active: true },
        { user_id: "b", name: "나", role: "hr", is_active: false },
        { user_id: "c", name: "다", role: "hr", is_active: true },
      ],
      error: null,
    });
    admin.listUsers.mockResolvedValue({
      data: {
        users: [
          { id: "a", email: "a@example.com", app_metadata: { role: "admin" } },
          { id: "b", email: "b@example.com", app_metadata: { role: "finance" } },
        ],
      },
      error: null,
    });
    const users = await listStaffUsers(client);
    expect(users.map((u) => [u.userId, u.email, u.isActive, u.needsSync])).toEqual([
      ["a", "a@example.com", true, false],
      ["b", "b@example.com", false, true],
      ["c", null, true, true],
    ]);
  });
});
