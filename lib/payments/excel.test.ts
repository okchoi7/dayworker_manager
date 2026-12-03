import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { buildPaymentWorkbook, type ExcelRow, paymentFileName } from "./excel";

const row = (overrides: Partial<ExcelRow> = {}): ExcelRow => ({
  bankName: "국민은행",
  account: "00123456789012345678",
  netPay: 108000,
  memo: "호텔 일용직",
  accountHolder: "김하나",
  name: "김하나",
  totalHours: 10.5,
  grossPay: 120000,
  employmentInsurance: 2000,
  deduction: 10000,
  ...overrides,
});

/** 만든 파일을 다시 읽어 시트를 돌려준다. */
async function read(rows: ExcelRow[]) {
  const buffer = await buildPaymentWorkbook({
    weekStart: "2026-11-09",
    weekEnd: "2026-11-15",
    rows,
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["지급내역"]);
  return workbook.worksheets[0];
}

/** 1번 컬럼부터의 값. 빈 칸은 null */
const values = (sheet: ExcelJS.Worksheet, rowNumber: number) =>
  Array.from({ length: 11 }, (_, n) => sheet.getRow(rowNumber).getCell(n + 1).value);

describe("buildPaymentWorkbook", () => {
  it("PRD 10장 순서의 11개 컬럼과 값을 쓴다", async () => {
    const sheet = await read([row()]);

    expect(values(sheet, 1)).toEqual([
      "근무주간",
      "은행",
      "계좌번호",
      "지급액",
      "입금계좌표시내용",
      "예금주",
      "이름",
      "총 근무시간",
      "총급여",
      "고용보험",
      "예수금",
    ]);
    expect(sheet.columnCount).toBe(11);
    expect(values(sheet, 2)).toEqual([
      "2026-11-09 ~ 2026-11-15",
      "국민은행",
      "00123456789012345678",
      108000,
      "호텔 일용직",
      "김하나",
      "김하나",
      10.5,
      120000,
      2000,
      10000,
    ]);
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
  });

  it("계좌번호는 텍스트 서식의 문자열이라 앞자리 0 이 남는다", async () => {
    const cell = (await read([row()])).getCell("C2");
    expect(cell.type).toBe(ExcelJS.ValueType.String);
    expect(cell.numFmt).toBe("@");
  });

  it("금액과 시간은 숫자 서식을 가진다", async () => {
    const sheet = await read([row()]);
    for (const address of ["D2", "I2", "J2", "K2", "D3"]) {
      expect(sheet.getCell(address).numFmt).toBe("#,##0");
    }
    expect(sheet.getCell("H2").numFmt).toBe("0.00");
  });

  it("주어진 순서대로 쓰고 마지막 행에 인원과 지급액 합계를 둔다", async () => {
    const sheet = await read([
      row({ name: "박두리", netPay: 70000 }),
      row({ name: "김하나", netPay: 50000 }),
    ]);

    expect(sheet.rowCount).toBe(4);
    expect([sheet.getCell("G2").value, sheet.getCell("G3").value]).toEqual(["박두리", "김하나"]);
    expect(values(sheet, 4)).toEqual([
      "합계 2명",
      null,
      null,
      120000,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("수식처럼 보이는 입력도 문자열로 남는다", async () => {
    const cell = (await read([row({ name: "=1+1" })])).getCell("G2");
    expect(cell.type).toBe(ExcelJS.ValueType.String);
    expect(cell.value).toBe("=1+1");
  });
});

describe("paymentFileName", () => {
  it.each([
    ["PRD 예시", "2026-11-09", "일용직지급_2026-11-2주차_20261203.xlsx"],
    ["월 경계는 월요일의 달", "2026-11-30", "일용직지급_2026-11-5주차_20261203.xlsx"],
    ["연말에 걸친 주는 월요일의 해", "2026-12-28", "일용직지급_2026-12-4주차_20261203.xlsx"],
    ["한 자리 달은 0 을 채움", "2027-02-01", "일용직지급_2027-02-1주차_20261203.xlsx"],
  ])("%s", (_, weekStart, expected) => {
    expect(paymentFileName(weekStart, "2026-12-03")).toBe(expected);
  });
});
