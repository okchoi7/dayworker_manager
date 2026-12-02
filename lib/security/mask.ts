// 마스킹 유틸 (순수 함수). 화면/로그 표시용.

/** 주민번호 → 000000-******* (앞 6자리만 노출) */
export function maskRrn(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length < 6) return "******-*******";
  return `${digits.slice(0, 6)}-*******`;
}

/** 계좌번호 → 뒤 4자리만 노출, 나머지는 * (하이픈 유지) */
export function maskAccount(input: string): string {
  const total = input.replace(/\D/g, "").length;
  if (total <= 4) return "*".repeat(Math.max(total, 4));
  let seen = 0;
  return [...input]
    .map((ch) => {
      if (!/\d/.test(ch)) return ch;
      seen += 1;
      return seen > total - 4 ? ch : "*";
    })
    .join("");
}

/** 연락처 → 010-****-1234 */
export function maskPhone(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length < 8) return "***-****-****";
  const head = digits.slice(0, 3);
  const tail = digits.slice(-4);
  return `${head}-****-${tail}`;
}
