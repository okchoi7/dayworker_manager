import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ROLE_HOME } from "@/lib/auth/permissions";
import { getStaffSession } from "@/lib/auth/session";

async function RoleRedirect(): Promise<never> {
  const session = await getStaffSession();
  if (!session) redirect("/auth/login");
  if (!session.isActive || !session.role) redirect("/auth/signout");
  redirect(ROLE_HOME[session.role]);
}

export default function Home() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">이동 중...</p>}>
      <RoleRedirect />
    </Suspense>
  );
}
