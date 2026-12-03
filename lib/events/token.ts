import "server-only";
import { randomBytes } from "node:crypto";

/** 추측 불가한 QR 토큰(256비트, base64url 43자). 형식은 events_qr_token_format 제약과 같아야 한다. */
export function generateQrToken(): string {
  return randomBytes(32).toString("base64url");
}
