// 서명 이미지 확인. 브라우저가 보낸 data URL 이 크기가 제한된 PNG 인지 본다.
// 빈 서명인지는 판정하지 않는다(화면에서만 막는다).

const PREFIX = "data:image/png;base64,";
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const SIGNATURE_MAX_BYTES = 200 * 1024;
export const SIGNATURE_MAX_SIDE = 2000;

/** 올바르지 않으면 null. */
export function decodeSignature(dataUrl: string): Buffer | null {
  if (!dataUrl.startsWith(PREFIX)) return null;
  const encoded = dataUrl.slice(PREFIX.length);
  // Buffer.from 은 잘못된 문자를 건너뛰므로 먼저 확인한다.
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null;

  const image = Buffer.from(encoded, "base64");
  // 시그니처(8) + IHDR 길이(4), 이름(4), 폭(4), 높이(4)
  if (image.length < 24 || image.length > SIGNATURE_MAX_BYTES) return null;
  if (!image.subarray(0, 8).equals(PNG_MAGIC)) return null;
  if (image.toString("latin1", 12, 16) !== "IHDR") return null;

  const sides = [image.readUInt32BE(16), image.readUInt32BE(20)];
  return sides.every((side) => side >= 1 && side <= SIGNATURE_MAX_SIDE) ? image : null;
}
