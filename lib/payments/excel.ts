// 지급 파일(xlsx) 생성(F008, PRD 10장). 계좌번호 원문은 파일에만 넣는다.
import ExcelJS from "exceljs";

import { weekLabelParts } from "@/lib/payroll/week";

export type ExcelRow = {
  bankName: string;
  /** 전체 계좌번호 원문 */
  account: string;
  netPay: number;
  memo: string;
  accountHolder: string;
  name: string;
  totalHours: number;
  grossPay: number;
  employmentInsurance: number;
  deduction: number;
};

type Column = {
  header: string;
  key: "week" | keyof ExcelRow;
  width: number;
  numFmt?: string;
};

const WON = "#,##0";

// 배열 순서가 PRD 10장의 컬럼 순서다.
const COLUMNS: readonly Column[] = [
  { header: "근무주간", key: "week", width: 26 },
  { header: "은행", key: "bankName", width: 14 },
  // 텍스트 서식이라 엑셀에서 다시 편집해도 앞자리 0 이 남는다.
  { header: "계좌번호", key: "account", width: 24, numFmt: "@" },
  { header: "지급액", key: "netPay", width: 14, numFmt: WON },
  { header: "입금계좌표시내용", key: "memo", width: 22 },
  { header: "예금주", key: "accountHolder", width: 12 },
  { header: "이름", key: "name", width: 12 },
  { header: "총 근무시간", key: "totalHours", width: 13, numFmt: "0.00" },
  { header: "총급여", key: "grossPay", width: 14, numFmt: WON },
  { header: "고용보험", key: "employmentInsurance", width: 12, numFmt: WON },
  { header: "예수금", key: "deduction", width: 12, numFmt: WON },
];

/** "지급내역" 시트 하나. rows 는 주어진 순서대로 쓰고 마지막 행에 인원 수와 지급액 합계를 둔다. */
export async function buildPaymentWorkbook(params: {
  weekStart: string;
  weekEnd: string;
  rows: readonly ExcelRow[];
}): Promise<Buffer> {
  const { weekStart, weekEnd, rows } = params;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("지급내역", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = COLUMNS.map(({ header, key, width, numFmt }) => ({
    header,
    key,
    width,
    style: numFmt ? { numFmt } : {},
  }));
  sheet.getRow(1).font = { bold: true };

  const week = `${weekStart} ~ ${weekEnd}`;
  for (const row of rows) sheet.addRow({ week, ...row });

  // 수식은 다시 계산하지 않는 뷰어에서 비어 보일 수 있어 값으로 넣는다.
  sheet.addRow({
    week: `합계 ${rows.length}명`,
    netPay: rows.reduce((sum, row) => sum + row.netPay, 0),
  }).font = { bold: true };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** "일용직지급_2026-11-2주차_20261203.xlsx". 연월은 주 월요일 기준, today 는 서울 기준 YYYY-MM-DD. */
export function paymentFileName(weekStart: string, today: string): string {
  const { year, month, week } = weekLabelParts(weekStart);
  const monthText = String(month).padStart(2, "0");
  return `일용직지급_${year}-${monthText}-${week}주차_${today.replaceAll("-", "")}.xlsx`;
}
