import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { isRole, type Role } from "@/lib/domain/roles";
import type { Database } from "@/lib/types/database";
import type { CreateUserInput, UpdateUserInput } from "@/lib/validation/user";

// 계정 관리 로직. client는 service role 클라이언트이며,
// 호출 전에 actorId가 검증된 admin 세션인지 확인해야 한다(app/(staff)/admin/users/actions.ts).
// DB 함수도 actorId가 활성 admin인지 다시 확인한다.

type Client = SupabaseClient<Database>;

export type StaffUser = {
  userId: string;
  name: string;
  email: string | null;
  role: Role;
  isActive: boolean;
  /** 로그인 토큰에 담기는 역할이 profiles와 다름. 다시 저장하면 맞춰진다. */
  needsSync: boolean;
};

const INTERNAL_MESSAGE = "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** DB 함수의 코드성 오류 메시지를 사용자용 응답으로 바꾼다. */
function rpcFailure(error: { message: string; code?: string }) {
  switch (error.message) {
    case "ACTOR_NOT_ADMIN":
      return fail("FORBIDDEN", "권한이 없습니다.");
    case "USER_NOT_FOUND":
      return fail("NOT_FOUND", "사용자를 찾을 수 없습니다.");
    case "LAST_ADMIN":
      return fail("CONFLICT", "마지막 관리자는 비활성화하거나 역할을 바꿀 수 없습니다.");
    case "SELF_CHANGE":
      return fail("CONFLICT", "본인의 역할 변경과 비활성화는 할 수 없습니다.");
    case "INVALID_NAME":
      return fail("VALIDATION", "이름을 입력해 주세요.");
  }
  if (error.code === "23505") return fail("CONFLICT", "이미 등록된 사용자입니다.");
  return fail("INTERNAL", INTERNAL_MESSAGE);
}

/** Auth 계정 생성 후 프로필 생성. 프로필 생성에 실패하면 계정을 삭제한다. */
export async function createUser(
  client: Client,
  actorId: string,
  input: CreateUserInput,
): Promise<ActionResult<{ userId: string }>> {
  const { data, error } = await client.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    app_metadata: { role: input.role },
  });
  if (error) {
    if (error.code === "email_exists" || error.code === "user_already_exists") {
      return fail("CONFLICT", "이미 사용 중인 이메일입니다.", { email: ["이미 사용 중인 이메일입니다."] });
    }
    if (error.code === "weak_password") {
      const message = "더 안전한 비밀번호를 입력해 주세요.";
      return fail("VALIDATION", message, { password: [message] });
    }
    return fail("INTERNAL", INTERNAL_MESSAGE);
  }

  const userId = data.user.id;
  const { error: profileError } = await client.rpc("admin_create_profile", {
    p_actor: actorId,
    p_user_id: userId,
    p_name: input.name,
    p_role: input.role,
  });
  if (profileError) {
    const { error: deleteError } = await client.auth.admin.deleteUser(userId);
    if (deleteError) {
      return fail("INTERNAL", "등록에 실패했고 로그인 계정이 남았습니다. 시스템 담당자에게 문의하세요.");
    }
    return rpcFailure(profileError);
  }
  return ok({ userId });
}

/**
 * 프로필(권한의 기준)을 먼저 바꾼 뒤 JWT용 app_metadata.role을 맞춘다.
 * 동기화에 실패하면 두 역할이 달라 접근이 차단되며(fail-closed), 다시 저장하면 복구된다.
 */
export async function updateUser(
  client: Client,
  actorId: string,
  input: UpdateUserInput,
): Promise<ActionResult> {
  const { error } = await client.rpc("admin_update_user", {
    p_actor: actorId,
    p_user_id: input.userId,
    p_name: input.name,
    p_role: input.role,
    p_is_active: input.isActive,
  });
  if (error) return rpcFailure(error);

  const { error: syncError } = await client.auth.admin.updateUserById(input.userId, {
    app_metadata: { role: input.role },
  });
  if (syncError) {
    return fail("INTERNAL", "저장했지만 로그인 권한 동기화에 실패했습니다. 다시 저장해 주세요.");
  }
  return ok();
}

const PAGE_SIZE = 1000;

/** 프로필이 있는 직원 목록(이름순). 이메일은 Auth에서 가져온다. 조회 실패 시 throw. */
export async function listStaffUsers(client: Client): Promise<StaffUser[]> {
  const { data: profiles, error } = await client
    .from("profiles")
    .select("user_id, name, role, is_active")
    .order("name");
  if (error) throw new Error("사용자 목록을 불러오지 못했습니다.");

  const accounts = new Map<string, { email: string | null; role: unknown }>();
  for (let page = 1; ; page++) {
    const { data, error: authError } = await client.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (authError) throw new Error("사용자 목록을 불러오지 못했습니다.");
    for (const user of data.users) {
      accounts.set(user.id, { email: user.email ?? null, role: user.app_metadata?.role });
    }
    if (data.users.length < PAGE_SIZE) break;
  }

  return profiles.map((p) => {
    const account = accounts.get(p.user_id);
    return {
      userId: p.user_id,
      name: p.name,
      email: account?.email ?? null,
      role: p.role,
      isActive: p.is_active,
      needsSync: !isRole(account?.role) || account.role !== p.role,
    };
  });
}
