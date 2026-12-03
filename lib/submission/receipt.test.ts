import { describe, expect, it } from "vitest";

import { receiptNumber } from "./receipt";

describe("receiptNumber", () => {
  it("근무 건 id 앞 8자리를 XXXX-XXXX 대문자로 만든다", () => {
    expect(receiptNumber("a1b2c3d4-e5f6-4789-8abc-def012345678")).toBe("A1B2-C3D4");
  });
});
