import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildContractValues,
  hashContractBody,
  renderContractBody,
  type ContractInput,
} from "./contract-body";

const input: ContractInput = {
  workerName: "홍길동",
  workDate: "2026-12-03",
  // DB 가 돌려주는 UTC 표기. 한국 시간 09:00~17:00.
  plannedStart: "2026-12-03T00:00:00+00:00",
  plannedEnd: "2026-12-03T08:00:00+00:00",
  workPlace: "호텔식음료팀 연회장",
  workTask: "홀서빙",
  hourlyWage: 10900,
  employer: { name: "회사", representative: "대표", address: "주소" },
};

/** 시드 마이그레이션의 계약서 템플릿 v1 */
function seedTemplate(): string {
  const sql = readFileSync(
    path.resolve(import.meta.dirname, "../../supabase/migrations/20260101000400_storage_seed.sql"),
    "utf8",
  );
  const body = sql.split("$contract$")[1];
  if (!body) throw new Error("시드에서 계약서 템플릿을 찾지 못했습니다.");
  return body;
}

describe("buildContractValues", () => {
  it("한국 시간과 표시 형식으로 바꾼다", () => {
    expect(buildContractValues(input)).toEqual({
      employer_name: "회사",
      employer_representative: "대표",
      employer_address: "주소",
      worker_name: "홍길동",
      work_date: "2026/12/03",
      start_time: "09:00",
      end_time: "17:00",
      work_place: "호텔식음료팀 연회장",
      work_task: "홀서빙",
      hourly_wage: "10,900",
      pay_date: "2026/12/07",
      break_minutes: "60",
      work_hours: "7",
    });
  });

  it("자정을 넘으면 종료 시각에 익일을 붙이고 30분은 소수로 쓴다", () => {
    const values = buildContractValues({
      ...input,
      plannedStart: "2026-12-03T18:00:00+09:00",
      plannedEnd: "2026-12-04T00:00:00+09:00",
    });
    expect(values).toMatchObject({
      start_time: "18:00",
      end_time: "익일 00:00",
      break_minutes: "30",
      work_hours: "5.5",
    });
  });
});

describe("renderContractBody", () => {
  it("시드 템플릿의 모든 항목을 채운다", () => {
    const body = renderContractBody(seedTemplate(), buildContractValues(input));
    expect(body).not.toMatch(/\{\{|\}\}/);
    expect(body).toContain("근로자 홍길동");
    expect(body).toContain("시급은 10,900원");
    expect(body).toContain("계약서상 근로시간은 7시간");
  });

  it("값에 든 항목 표시는 다시 치환하지 않는다", () => {
    expect(renderContractBody("{{a}} {{b}}", { a: "{{b}}", b: "값" })).toBe("{{b}} 값");
  });

  it.each([
    ["값이 없는 항목", "{{a}} {{unknown}}"],
    ["빈 값", "{{empty}}"],
    ["객체 기본 속성 이름", "{{constructor}}"],
    ["형식이 다른 표시", "{{ a }}"],
    ["닫히지 않은 표시", "{{a"],
  ])("%s 은 거부", (_, template) => {
    expect(() => renderContractBody(template, { a: "값", empty: "  " })).toThrow();
  });
});

describe("hashContractBody", () => {
  it("UTF-8 SHA-256 hex", () => {
    expect(hashContractBody("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashContractBody("계약")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("같은 입력은 같은 해시, 값이 바뀌면 다른 해시", () => {
    const hash = (over: Partial<ContractInput>) =>
      hashContractBody(
        renderContractBody(seedTemplate(), buildContractValues({ ...input, ...over })),
      );
    expect(hash({})).toBe(hash({}));
    expect(hash({ hourlyWage: 11000 })).not.toBe(hash({}));
  });
});
