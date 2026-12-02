import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

// 비활성 계정 등 서버 가드에서 세션을 제거할 때 사용한다.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const url = request.nextUrl.clone();
  url.pathname = "/auth/login";
  url.search = "?error=inactive";
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
