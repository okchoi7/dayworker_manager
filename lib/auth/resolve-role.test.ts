import { describe, expect, it } from "vitest";

import { resolveRole } from "./resolve-role";

describe("resolveRole", () => {
  it("JWT와 프로필 역할이 같으면 인정", () => {
    expect(resolveRole("hr", "hr")).toBe("hr");
  });
  it("역할 변경 전 토큰, 프로필 없음, 잘못된 값은 거부", () => {
    expect(resolveRole("admin", "hr")).toBeNull();
    expect(resolveRole("admin", undefined)).toBeNull();
    expect(resolveRole(undefined, "admin")).toBeNull();
    expect(resolveRole("root", "root")).toBeNull();
  });
});
