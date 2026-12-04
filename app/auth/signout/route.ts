import { NextResponse, type NextRequest } from "next/server";

import { getStaffSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

// 비활성 계정, 역할 변경 등으로 서버 가드에서 세션을 제거할 때 사용한다.
export async function GET(request: NextRequest) {
  // 안내 사유는 주소에서 받지 않고 세션을 지우기 전에 서버에서 판단한다. 비활성이 우선한다.
  const session = await getStaffSession();
  const reason = session?.isActive && session.roleChanged ? "role-changed" : "inactive";

  const supabase = await createClient();
  await supabase.auth.signOut();

  const url = request.nextUrl.clone();
  url.pathname = "/auth/login";
  url.search = `?error=${reason}`;
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
