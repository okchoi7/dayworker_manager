import { Forbidden } from "@/components/auth/forbidden";
import { requireRole } from "@/lib/auth/guards";

export default async function Page() {
  const session = await requireRole("admin", "finance");
  if (!session) return <Forbidden />;
  return <h1 className="text-2xl font-bold">지급 정보 조회</h1>;
}
