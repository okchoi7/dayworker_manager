export function Forbidden() {
  return (
    <div role="alert" className="flex max-w-md flex-col gap-2">
      <p className="text-sm font-medium text-muted-foreground">403</p>
      <h1 className="text-2xl font-bold">접근 권한이 없습니다</h1>
      <p className="text-sm text-muted-foreground">
        이 화면을 볼 수 있는 권한이 없는 계정입니다. 왼쪽 메뉴에서 사용 가능한
        화면을 선택하거나 관리자에게 문의하세요.
      </p>
    </div>
  );
}
