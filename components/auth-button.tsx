import Link from "next/link";
import { buttonVariants } from "./ui/button";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "./logout-button";

export async function AuthButton() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  return user ? (
    <div className="flex items-center gap-4">
      {user.email}
      <LogoutButton />
    </div>
  ) : (
    <Link
      href="/auth/login"
      className={buttonVariants({ size: "sm", variant: "outline" })}
    >
      로그인
    </Link>
  );
}
