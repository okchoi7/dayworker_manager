// 주민등록번호 정규화/검증 (순수 함수). 오류에 입력 원문을 포함하지 않는다.

/** 체크섬 불일치를 오류로 볼지 여부. 2020.10 이후 발급 번호 등 허용이 필요하면 false. */
export const RRN_STRICT_CHECKSUM = true;

const WEIGHTS = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];

/** 숫자 13자리만 남긴다. 형식이 맞지 않으면 null. */
export function normalizeRrn(input: string): string | null {
  const digits = input.replace(/-/g, "");
  return /^\d{13}$/.test(digits) ? digits : null;
}

export function isValidRrnChecksum(digits13: string): boolean {
  if (!/^\d{13}$/.test(digits13)) return false;
  const sum = WEIGHTS.reduce((acc, w, i) => acc + w * Number(digits13[i]), 0);
  const check = (11 - (sum % 11)) % 10;
  return check === Number(digits13[12]);
}

/** 생년월일(성별 코드 기준 세기)과 성별 코드 유효성. */
export function isValidRrnDate(digits13: string): boolean {
  const g = Number(digits13[6]);
  if (g < 1 || g > 8) return false;
  const century = g <= 2 || g === 5 || g === 6 ? 1900 : g <= 4 || g === 7 || g === 8 ? 2000 : 1800;
  const y = century + Number(digits13.slice(0, 2));
  const m = Number(digits13.slice(2, 4));
  const d = Number(digits13.slice(4, 6));
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isValidRrn(input: string, strict = RRN_STRICT_CHECKSUM): boolean {
  const digits = normalizeRrn(input);
  if (!digits || !isValidRrnDate(digits)) return false;
  return strict ? isValidRrnChecksum(digits) : true;
}
