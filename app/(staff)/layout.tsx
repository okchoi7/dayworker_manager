import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { EnvVarWarning } from "@/components/env-var-warning";
import { LogoutButton } from "@/components/logout-button";
import { SidebarNav } from "@/components/staff/sidebar-nav";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { getNavItemsForRole } from "@/lib/auth/permissions";
import { getStaffSession } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/domain/roles";
import { hasEnvVars } from "@/lib/utils";

// 세션(쿠키)을 읽는 부분은 Suspense 안에서 스트리밍한다.
// 이동 시 layout은 재실행되지 않으므로 권한 검사는 각 페이지의 requireRole이 담당한다.
async function StaffShell({ children }: { children: React.ReactNode }) {
  const session = await getStaffSession();
  if (!session) redirect("/auth/login");
  if (!session.isActive || !session.role) redirect("/auth/signout");

  const items = getNavItemsForRole(session.role);

  return (
    <>
      <header className="flex h-14 items-center justify-between border-b px-4 text-sm print:hidden">
        <Link href="/" className="font-semibold">
          연회장 일용직 관리
        </Link>
        <div className="flex items-center gap-3">
          <span>
            {session.name ?? session.email}
            <span className="ml-2 text-muted-foreground">
              {ROLE_LABELS[session.role]}
            </span>
          </span>
          <LogoutButton />
          <ThemeSwitcher />
        </div>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b p-2 md:w-56 md:border-b-0 md:border-r md:p-4 print:hidden">
          <SidebarNav items={items} />
        </aside>
        <main className="min-w-0 flex-1 p-4 md:p-6 print:p-0">{children}</main>
      </div>
    </>
  );
}

export default function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!hasEnvVars) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <EnvVarWarning />
      </div>
    );
  }
  return (
    <div className="flex min-h-screen flex-col print:min-h-0">
      <Suspense
        fallback={
          <p className="p-6 text-sm text-muted-foreground">불러오는 중...</p>
        }
      >
        <StaffShell>{children}</StaffShell>
      </Suspense>
    </div>
  );
}
