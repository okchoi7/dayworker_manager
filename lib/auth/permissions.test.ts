import { describe, expect, it } from "vitest";

import { ROLES } from "@/lib/domain/roles";
import { NAV_ITEMS, ROLE_HOME, canAccess, getNavItemsForRole } from "./permissions";

describe("ROLE_HOME", () => {
  it("역할별 첫 화면", () => {
    expect(ROLE_HOME).toEqual({
      banquet: "/events",
      hr: "/payroll",
      finance: "/payments",
      admin: "/admin/users",
    });
  });
  it("첫 화면은 해당 역할이 접근 가능해야 한다", () => {
    for (const role of ROLES) expect(canAccess(role, ROLE_HOME[role])).toBe(true);
  });
});

describe("canAccess (모든 역할 x 모든 경로)", () => {
  for (const role of ROLES) {
    for (const item of NAV_ITEMS) {
      const expected = item.roles.includes(role);
      it(`${role} -> ${item.href}: ${expected}`, () => {
        expect(canAccess(role, item.href)).toBe(expected);
        expect(canAccess(role, `${item.href}/123`)).toBe(expected);
      });
    }
  }
  it("admin은 모든 메뉴에 접근", () => {
    expect(getNavItemsForRole("admin")).toHaveLength(NAV_ITEMS.length);
  });
  it("메뉴에 없는 경로와 접두사만 같은 경로는 거부", () => {
    for (const role of ROLES) {
      expect(canAccess(role, "/")).toBe(false);
      expect(canAccess(role, "/unknown")).toBe(false);
      expect(canAccess(role, "/eventsX")).toBe(false);
      expect(canAccess(role, "/admin")).toBe(false);
    }
  });
  it("쿼리/해시/끝 슬래시는 무시", () => {
    expect(canAccess("banquet", "/events/?a=1")).toBe(true);
    expect(canAccess("hr", "/events#x")).toBe(false);
  });
});
