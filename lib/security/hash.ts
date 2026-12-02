import "server-only";
import { createHmac } from "node:crypto";
import { getHmacKey } from "./keys";
import { normalizeRrn } from "./rrn";

/** 주민번호 중복 식별용 HMAC-SHA256(hex). 하이픈 유무와 무관하게 동일 값. */
export function hashRrn(rrn: string): string {
  const digits = normalizeRrn(rrn);
  if (!digits) throw new Error("주민등록번호 형식이 올바르지 않습니다.");
  return createHmac("sha256", getHmacKey()).update(digits).digest("hex");
}
