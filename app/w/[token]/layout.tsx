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
