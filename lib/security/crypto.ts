import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getEncryptionKey } from "./keys";

// 포맷: v1:<iv>:<tag>:<ciphertext> (base64url). AAD로 컬럼 용도를 묶어 다른 컬럼으로의 치환을 막는다.
export type PiiPurpose = "rrn" | "account";

const VERSION = "v1";

export function encryptPii(plain: string, purpose: PiiPurpose): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(purpose));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(":");
}

/** 감사 로그 없이 복호화한다. 직접 호출하지 말고 `lib/security/decrypt.ts`의 진입점을 사용할 것. */
export function decryptPiiUnsafe(payload: string, purpose: PiiPurpose): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error("암호문 형식이 올바르지 않습니다.");
  try {
    const [, iv, tag, ct] = parts.map((p, i) => (i === 0 ? p : Buffer.from(p, "base64url"))) as [string, Buffer, Buffer, Buffer];
    const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("복호화에 실패했습니다.");
  }
}
