import type { Metadata } from "next";

// 주소에 접속 토큰이 있으므로 검색 노출과 Referer 전송을 막는다.
export const metadata: Metadata = {
  title: "근무 신청",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function WorkerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-6 px-4 py-6">
      {/* 단계 표시 영역 (Task 011~013에서 구현) */}
      {children}
    </main>
  );
}
