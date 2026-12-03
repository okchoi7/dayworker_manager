import "server-only";

// 키는 호출 시점에 읽는다(모듈 로드 시 빌드 실패 방지). 오류에 키 값은 포함하지 않는다.
function loadKey(name: "PII_ENCRYPTION_KEY" | "RRN_HMAC_KEY" | "SUBMIT_SESSION_SECRET"): Buffer {
  const raw = process.env[name];
  if (!raw) throw new Error(`${name} 환경변수가 설정되지 않았습니다.`);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error(`${name}는 32바이트 base64 값이어야 합니다.`);
  return key;
}

export function getEncryptionKey(): Buffer {
  const enc = loadKey("PII_ENCRYPTION_KEY");
  assertKeysSeparated(enc, loadKey("RRN_HMAC_KEY"));
  return enc;
}

export function getHmacKey(): Buffer {
  const hmac = loadKey("RRN_HMAC_KEY");
  assertKeysSeparated(loadKey("PII_ENCRYPTION_KEY"), hmac);
  return hmac;
}

/** 근로자 제출 세션 서명과 IP 해시용. 개인정보 키를 재사용하지 않는다. */
export function getSubmitSessionKey(): Buffer {
  const key = loadKey("SUBMIT_SESSION_SECRET");
  for (const name of ["PII_ENCRYPTION_KEY", "RRN_HMAC_KEY"] as const) {
    const other = process.env[name];
    if (other && Buffer.from(other, "base64").equals(key)) {
      throw new Error(`SUBMIT_SESSION_SECRET는 ${name}와 다른 값이어야 합니다.`);
    }
  }
  return key;
}

function assertKeysSeparated(a: Buffer, b: Buffer) {
  if (a.equals(b)) throw new Error("PII_ENCRYPTION_KEY와 RRN_HMAC_KEY는 서로 다른 값이어야 합니다.");
}
