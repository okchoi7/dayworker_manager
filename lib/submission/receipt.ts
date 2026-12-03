// 근로자에게 보여 주는 접수 번호. 따로 저장하지 않고 근무 건 id 앞 8자리에서 만든다.
// 안내용일 뿐이며 접근 권한의 근거로 쓰지 않는다.

export function receiptNumber(shiftId: string): string {
  const head = shiftId.replaceAll("-", "").slice(0, 8).toUpperCase();
  return `${head.slice(0, 4)}-${head.slice(4)}`;
}
