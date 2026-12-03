import { Forbidden } from "@/components/auth/forbidden";
import { RoleProgramMatrix } from "@/components/staff/users/role-program-matrix";
import { UserCreateForm } from "@/components/staff/users/user-create-form";
import { UserTable } from "@/components/staff/users/user-table";
import { requireRole } from "@/lib/auth/guards";
import { createServiceClient } from "@/lib/supabase/service";
import { listStaffUsers, type StaffUser } from "@/lib/users/service";

async function loadUsers(): Promise<StaffUser[] | null> {
  try {
    return await listStaffUsers(createServiceClient());
  } catch {
    return null;
  }
}

export default async function Page() {
  // service role 조회는 admin 확인 뒤에만 실행한다.
  const session = await requireRole("admin");
  if (!session) return <Forbidden />;
  const users = await loadUsers();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">사용자 권한 관리</h1>
      <UserCreateForm />
      {users ? (
        <UserTable users={users} currentUserId={session.userId} />
      ) : (
        <p role="alert" className="text-sm text-destructive">
          사용자 목록을 불러오지 못했습니다. 서버 설정을 확인해 주세요.
        </p>
      )}
      <RoleProgramMatrix />
    </div>
  );
}
