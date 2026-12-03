import { formatWon } from "@/components/staff/payroll/format";
import type { PaymentWeekView } from "@/lib/payments/queries";

const th = "px-3 py-2 text-left font-medium";
const td = "px-3 py-3";

/** 이체 정보 목록. 계좌번호는 서버에서 마스킹한 값만 받는다. */
export function PaymentTable({ view }: { view: PaymentWeekView }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm whitespace-nowrap">
        <caption className="sr-only">근로자별 지급 정보</caption>
        <thead className="border-b bg-muted/50">
          <tr>
            <th scope="col" className={th}>
              이름
            </th>
            <th scope="col" className={th}>
              은행
            </th>
            <th scope="col" className={th}>
              계좌번호
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              지급액
            </th>
            <th scope="col" className={th}>
              입금계좌표시내용
            </th>
            <th scope="col" className={th}>
              예금주
            </th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.workerId} className="border-b last:border-0">
              <th scope="row" className={`${td} text-left font-medium`}>
                {row.name}
              </th>
              <td className={td}>{row.bankName ?? "-"}</td>
              <td className={`${td} tabular-nums`}>
                {row.accountMasked ?? <span className="text-destructive">확인 불가</span>}
              </td>
              <td className={`${td} text-right tabular-nums`}>{formatWon(row.netPay)}</td>
              <td className={td}>{view.memo || "-"}</td>
              <td className={td}>{row.accountHolder}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t bg-muted/50 font-medium">
          <tr>
            <th scope="row" colSpan={3} className={th}>
              합계 {view.headcount}명
            </th>
            <td className="px-3 py-2 text-right tabular-nums">{formatWon(view.totalNetPay)}</td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
