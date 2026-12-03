import { describe, expect, it } from "vitest";

import { decodeSignature, SIGNATURE_MAX_BYTES } from "./signature";

function png(width = 600, height = 200, size = 64) {
  const image = Buffer.alloc(size);
  image.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  image.writeUInt32BE(13, 8);
  image.write("IHDR", 12, "latin1");
  image.writeUInt32BE(width, 16);
  image.writeUInt32BE(height, 20);
  return image;
}
const url = (image: Buffer) => `data:image/png;base64,${image.toString("base64")}`;

describe("decodeSignature", () => {
  it("PNG 를 바이트로 돌려준다", () => {
    expect(decodeSignature(url(png()))).toEqual(png());
  });

  it.each([
    ["다른 형식 표시", `data:image/jpeg;base64,${png().toString("base64")}`],
    ["base64 아님", "data:image/png;base64,!!!!"],
    ["빈 내용", "data:image/png;base64,"],
    ["PNG 가 아닌 내용", url(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))],
    ["너무 짧음", url(png().subarray(0, 20))],
    ["크기 초과", url(png(600, 200, SIGNATURE_MAX_BYTES + 1))],
    ["폭 0", url(png(0, 200))],
    ["폭 초과", url(png(2001, 200))],
    ["높이 초과", url(png(600, 2001))],
  ])("%s -> null", (_, value) => {
    expect(decodeSignature(value)).toBeNull();
  });
});
