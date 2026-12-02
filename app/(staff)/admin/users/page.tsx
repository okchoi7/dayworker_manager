import { Forbidden } from "@/components/auth/forbidden";
import { requireRole } from "@/lib/auth/guards";

export default async function Page() {
  const session = await requireRole("admin");
  if (!session) return <Forbidden />;
  return <h1 className="text-2xl font-bold">사용자 권한 관리</h1>;
}
