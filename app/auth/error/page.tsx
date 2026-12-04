import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// 주소의 error 값은 누구나 바꿀 수 있으므로 화면에 옮기지 않는다.
export default function Page() {
  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">인증하지 못했습니다</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                링크가 만료되었거나 잘못되었습니다. 다시 시도해 주세요.
              </p>
              <Link href="/auth/login" className="text-sm underline underline-offset-4">
                로그인으로 돌아가기
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
