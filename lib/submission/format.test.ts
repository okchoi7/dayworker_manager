import { describe, expect, it } from "vitest";

import { formatPhone, formatRrn, HALF_HOUR_OPTIONS } from "./format";

describe("formatPhone", () => {
  it.each([
    ["", ""],
    ["010", "010"],
    ["0101", "010-1"],
    ["0101234", "010-1234"],
    ["01012345", "010-123-45"],
    ["0111234567", "011-123-4567"],
    ["01012345678", "010-1234-5678"],
    ["010-1234-5678999", "010-1234-5678"],
    ["010 abc 1234", "010-1234"],
  ])("%j -> %j", (input, output) => expect(formatPhone(input)).toBe(output));
});

describe("formatRrn", () => {
  it.each([
    ["900101", "900101"],
    ["9001011", "900101-1"],
    ["900101-12345689999", "900101-1234568"],
  ])("%j -> %j", (input, output) => expect(formatRrn(input)).toBe(output));
});

it("시간 선택지는 30분 단위 48개", () => {
  expect(HALF_HOUR_OPTIONS).toHaveLength(48);
  expect(HALF_HOUR_OPTIONS.slice(0, 3)).toEqual(["00:00", "00:30", "01:00"]);
  expect(HALF_HOUR_OPTIONS.at(-1)).toBe("23:30");
});
