import { describe, expect, it } from "vitest";

import { AUDIT_ACTIONS } from "@/lib/domain/audit";
import type { Json } from "@/lib/types/database";
import { actionLabel, codeTargetLabel, describeMeta, redactNumbers } from "./describe";

describe("actionLabel", () => {
  it("모든 행위에 한국어 이름이 있고, 모르는 행위는 원문", () => {
    for (const action of AUDIT_ACTIONS) expect(actionLabel(action)).not.toBe(action);
    expect(actionLabel("x.y")).toBe("x.y");
    expect(actionLabel("toString")).toBe("toString");
  });
});

describe("describeMeta", () => {
  it.each<[string, Json, string[]]>([
    [
      "pii.decrypt",
      { field: "account", reason: "payments.view", worker_ids: ["id-a", "id-b"] },
      ["항목 계좌번호", "사유 지급 정보 조회", "인원 2명"],
    ],
    [
      "excel.download",
      { week_start: "2026-11-09", headcount: 2, total_net_pay: 331342 },
      ["주 시작일 2026-11-09", "인원 2명", "지급액 합계 331,342원"],
    ],
    [
      "payroll.close",
      { week_start: "2026-11-09", headcount: 1, gross_total: 1000, net_total: 990 },
      ["주 시작일 2026-11-09", "인원 1명", "총급여 합계 1,000원", "지급액 합계 990원"],
    ],
    [
      "payroll.reopen",
      { week_start: "2026-11-09", reason: "2026-11-10 시간 정정" },
      ["주 시작일 2026-11-09", "취소 사유 2026-11-10 시간 정정"],
    ],
    [
      "payroll.edit",
      {
        old: { deduction: 0, net_pay: 1000, base_pay: 5, is_manually_edited: false },
        new: { deduction: 100, net_pay: 900, base_pay: 5, is_manually_edited: true },
      },
      ["예수금 0원 → 100원", "차인지급액 1,000원 → 900원", "수기 수정 아니오 → 예"],
    ],
    ["user.create", { role: "hr" }, ["역할 인사 담당자"]],
    ["user.role_change", { from: "hr", to: "admin" }, ["역할 인사 담당자 → 관리자"]],
    ["user.deactivate", {}, []],
    ["user.activate", {}, []],
    ["contract.view", { shiftId: "shift-id" }, []],
    ["event.qr_reissue", {}, []],
    [
      "code.change",
      { op: "insert", new: { effective_from: "2027-01-01", hourly_wage: 11000 } },
      ["등록", "적용일 2027-01-01", "시급 11,000원"],
    ],
    [
      "code.change",
      { op: "delete", old: { holiday_date: "2026-12-25", name: "성탄절" } },
      ["삭제", "공휴일 2026-12-25", "이름 성탄절"],
    ],
    [
      "code.change",
      {
        op: "update",
        old: { code: "004", name: "국민은행", is_active: true },
        new: { code: "004", name: "국민은행", is_active: false },
      },
      ["수정", "대상 국민은행", "사용 예 → 아니오"],
    ],
  ])("%s 요약", (action, meta, expected) => {
    expect(describeMeta(action, meta)).toEqual(expected);
  });

  it("설정값은 이름만 보여 준다", () => {
    const meta = {
      op: "update",
      old: { key: "employer_info", value: { representative: "홍길동" } },
      new: { key: "employer_info", value: { representative: "김철수" } },
    };
    expect(describeMeta("code.change", meta)).toEqual(["사업주 정보 수정"]);
    expect(codeTargetLabel("app_settings", meta)).toBe("사업주 정보");
  });

  it("허용하지 않은 키와 형식이 다른 값은 내보내지 않는다", () => {
    const secrets = {
      account: "110234567890",
      account_enc: "v1:aaa",
      rrn: "900101-1234567",
      phone: "010-1234-5678",
      token: "secret-token",
    };
    const meta = {
      ...secrets,
      field: secrets.account,
      reason: secrets.phone,
      role: secrets.rrn,
      from: secrets.phone,
      to: secrets.token,
      headcount: secrets.account,
      old: { ...secrets, net_pay: 1 },
      new: { ...secrets, net_pay: 2 },
      op: "update",
    };
    for (const action of [...AUDIT_ACTIONS, "unknown.action"]) {
      const output = describeMeta(action, meta).join("\n");
      for (const value of Object.values(secrets)) expect(output).not.toContain(value);
    }
  });

  it.each<[Json]>([[null], ["text"], [1], [[]]])("객체가 아닌 meta %j", (meta) => {
    for (const action of AUDIT_ACTIONS) expect(describeMeta(action, meta)).toEqual([]);
  });
});

describe("redactNumbers", () => {
  it.each([
    ["주민 900101-1234567 확인", "주민 ******-******* 확인"],
    ["계좌 110-234-567890", "계좌 ***-***-******"],
    ["연락처 010 1234 5678", "연락처 *** **** ****"],
    ["번호 123456", "번호 ******"],
    ["2026-11-09 근무 12345원 정정", "2026-11-09 근무 12345원 정정"],
    ["2026.11.09. 정정, 1,000,000원", "2026.11.09. 정정, 1,000,000원"],
    ["2026-11-09-123456", "****-**-**-******"],
  ])("%s", (input, expected) => {
    expect(redactNumbers(input)).toBe(expected);
  });
});
