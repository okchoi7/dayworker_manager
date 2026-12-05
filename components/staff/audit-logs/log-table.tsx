import type { AuditLogItem } from "@/lib/audit/queries";

// sv-SE 로캘은 YYYY-MM-DD HH:mm:ss 형식이다.
const timeFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  dateStyle: "short",
  timeStyle: "medium",
});

const th = "px-3 py-2 text-left font-medium";
const td = "px-3 py-3";

export function LogTable({ rows }: { rows: readonly AuditLogItem[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">감사 로그 목록(최신순, 한국 시간)</caption>
        <thead className="border-b bg-muted/50 whitespace-nowrap">
          <tr>
            <th scope="col" className={th}>
              일시
            </th>
            <th scope="col" className={th}>
              사용자
            </th>
            <th scope="col" className={th}>
              행위
            </th>
            <th scope="col" className={th}>
              대상
            </th>
            <th scope="col" className={th}>
              상세
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b align-top last:border-0">
              <td className={`${td} whitespace-nowrap tabular-nums`}>
                <time dateTime={row.createdAt}>{timeFormat.format(new Date(row.createdAt))}</time>
              </td>
              <td className={`${td} whitespace-nowrap`}>{row.actorName}</td>
              <td className={`${td} whitespace-nowrap`}>{row.actionLabel}</td>
              <td className={`${td} min-w-40 wrap-anywhere`}>{row.target}</td>
              <td className={`${td} min-w-56 wrap-anywhere`}>
                {row.details.length === 0 ? (
                  "-"
                ) : (
                  <ul>
                    {row.details.map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
