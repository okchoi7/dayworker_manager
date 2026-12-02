import Link from "next/link";
import { Suspense } from "react";

import { AuthButton } from "@/components/auth-button";
import { EnvVarWarning } from "@/components/env-var-warning";
import { SidebarNav } from "@/components/staff/sidebar-nav";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { NAV_ITEMS } from "@/lib/auth/permissions";
import { hasEnvVars } from "@/lib/utils";

export default function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4 text-sm">
        <Link href="/" className="font-semibold">
          연회장 일용직 관리
        </Link>
        <div className="flex items-center gap-2">
          {!hasEnvVars ? (
            <EnvVarWarning />
          ) : (
            <Suspense>
              <AuthButton />
            </Suspense>
          )}
          <ThemeSwitcher />
        </div>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b p-2 md:w-56 md:border-b-0 md:border-r md:p-4">
          {/* Task 005에서 역할별 필터(getNavItemsForRole) 적용 */}
          <SidebarNav items={NAV_ITEMS} />
        </aside>
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
