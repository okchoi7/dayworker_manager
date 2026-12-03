import { describe, expect, it } from "vitest";

import { checkItemResults } from "./consent-items";

const items = [
  { key: "ga", label: "가", required: true, text: "t" },
  { key: "na", label: "나", required: false, text: "t" },
];

describe("checkItemResults", () => {
  it.each([
    ["모두 동의", { ga: true, na: true }, true],
    ["선택 항목 거부", { ga: true, na: false }, true],
    ["필수 항목 거부", { ga: false, na: true }, false],
    ["누락된 키", { ga: true }, false],
    ["알 수 없는 키가 더 있음", { ga: true, na: true, da: true }, false],
    ["키가 바뀜", { ga: true, da: true }, false],
  ] as [string, Record<string, boolean>, boolean][])("%s", (_, results, expected) => {
    expect(checkItemResults(items, results)).toBe(expected);
  });

  it("항목이 없는 동의서는 통과시키지 않는다", () => {
    expect(checkItemResults([], {})).toBe(false);
  });
});
