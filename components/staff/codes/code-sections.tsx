import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pickEffective, rateToPercent } from "@/lib/codes/rates";
import type { BankRow, InsuranceRateRow, PublicHolidayRow, WageRateRow } from "@/lib/types/database";
import type { EmployerInfoInput } from "@/lib/validation/code";
import {
  BankCreateForm,
  EmployerInfoForm,
  HolidayForm,
  InsuranceRateForm,
  PaymentMemoForm,
  WageRateForm,
} from "./code-forms";
import { BankTableRow, DeleteHolidayButton, DeleteRateButton } from "./code-row-actions";

const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const percent = (rate: number) => `${rateToPercent(rate)}%`;

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
    </Card>
  );
}

function Table({
  caption,
  headers,
  empty,
  children,
}: {
  caption: string;
  headers: readonly string[];
  empty: boolean;
  children: ReactNode;
}) {
  if (empty) return <p className="text-sm text-muted-foreground">등록된 항목이 없습니다.</p>;
  return (
    <div className="max-h-96 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b bg-muted/50 text-left">
          <tr>
            {headers.map((label) => (
              <th key={label} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function RateLookup({
  date,
  wage,
  insuranceRate,
}: {
  date: string;
  /** 해당 날짜에 적용할 값이 없거나 조회에 실패하면 null */
  wage: number | null;
  insuranceRate: number | null;
}) {
  return (
    <Section title="기준일 적용값 조회" description="급여 계산에 쓰이는 날짜별 시급과 고용보험 요율입니다.">
      <form action="/admin/codes" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="lookup-date">기준일</Label>
          <Input key={date} id="lookup-date" name="date" type="date" defaultValue={date} />
        </div>
        <Button type="submit" variant="outline">
          조회
        </Button>
      </form>
      <dl className="flex flex-wrap gap-6 text-sm" aria-live="polite">
        <div>
          <dt className="text-muted-foreground">{date} 시급</dt>
          <dd data-testid="lookup-wage" className="text-lg font-semibold">
            {wage === null ? "조회할 수 없음" : won(wage)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{date} 고용보험 요율</dt>
          <dd data-testid="lookup-insurance" className="text-lg font-semibold">
            {insuranceRate === null ? "조회할 수 없음" : percent(insuranceRate)}
          </dd>
        </div>
      </dl>
    </Section>
  );
}

/** rows는 적용 시작일 내림차순 */
function RateTable<T extends { id: string; effective_from: string }>({
  kind,
  caption,
  valueLabel,
  rows,
  today,
  format,
}: {
  kind: "wage" | "insurance";
  caption: string;
  valueLabel: string;
  rows: readonly T[];
  today: string;
  format: (row: T) => string;
}) {
  const current = pickEffective(rows, today);
  const earliestId = rows.at(-1)?.id;
  return (
    <Table caption={caption} headers={["적용 시작일", valueLabel, "상태", "관리"]} empty={rows.length === 0}>
      {rows.map((row) => (
        <tr key={row.id} className="border-b align-top last:border-0">
          <th scope="row" className="whitespace-nowrap px-3 py-3 text-left font-medium">
            {row.effective_from}
          </th>
          <td className="whitespace-nowrap px-3 py-3">{format(row)}</td>
          <td className="px-3 py-3">
            {row.id === current?.id ? (
              <Badge>적용 중</Badge>
            ) : (
              <Badge variant="outline">{row.effective_from > today ? "예정" : "지난 값"}</Badge>
            )}
          </td>
          <td className="px-3 py-2">
            {row.id === earliestId ? (
              <span className="text-muted-foreground">기준값</span>
            ) : (
              <DeleteRateButton kind={kind} id={row.id} label={`${row.effective_from} ${valueLabel}`} />
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}

const rateDescription =
  "이력으로 관리합니다. 잘못 등록한 값은 삭제 후 다시 등록하며, 마감된 기간에는 소급 적용할 수 없습니다.";

export function WageRateSection({ rows, today }: { rows: readonly WageRateRow[]; today: string }) {
  return (
    <Section title="시급" description={rateDescription}>
      <WageRateForm />
      <RateTable
        kind="wage"
        caption="시급 이력"
        valueLabel="시급"
        rows={rows}
        today={today}
        format={(row) => won(row.hourly_wage)}
      />
    </Section>
  );
}

export function InsuranceRateSection({
  rows,
  today,
}: {
  rows: readonly InsuranceRateRow[];
  today: string;
}) {
  return (
    <Section title="고용보험 요율" description={rateDescription}>
      <InsuranceRateForm />
      <RateTable
        kind="insurance"
        caption="고용보험 요율 이력"
        valueLabel="요율"
        rows={rows}
        today={today}
        format={(row) => percent(row.rate)}
      />
    </Section>
  );
}

export function BankSection({ rows }: { rows: readonly BankRow[] }) {
  return (
    <Section title="은행" description="은행은 삭제하지 않고 비활성화합니다. 코드는 바꿀 수 없습니다.">
      <BankCreateForm />
      <Table caption="은행 목록" headers={["코드", "은행명", "상태", "관리"]} empty={rows.length === 0}>
        {rows.map((bank) => (
          <BankTableRow key={bank.id} bank={bank} />
        ))}
      </Table>
    </Section>
  );
}

export function HolidaySection({ rows }: { rows: readonly PublicHolidayRow[] }) {
  return (
    <Section
      title="법정공휴일"
      description="휴일근로수당 대상일입니다. 마감된 주차의 날짜는 바꿀 수 없습니다."
    >
      <HolidayForm />
      <Table caption="법정공휴일 목록" headers={["날짜", "이름", "관리"]} empty={rows.length === 0}>
        {rows.map((holiday) => (
          <tr key={holiday.id} className="border-b align-top last:border-0">
            <th scope="row" className="whitespace-nowrap px-3 py-3 text-left font-medium">
              {holiday.holiday_date}
            </th>
            <td className="px-3 py-3">{holiday.name}</td>
            <td className="px-3 py-2">
              <DeleteHolidayButton id={holiday.id} label={`${holiday.holiday_date} ${holiday.name}`} />
            </td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

export function SettingsSection({
  employer,
  memo,
}: {
  employer: EmployerInfoInput;
  memo: string;
}) {
  return (
    <Section title="고정 설정값" description="근로계약서의 사업주 정보와 지급 엑셀의 입금계좌표시내용입니다.">
      <EmployerInfoForm value={employer} />
      <hr />
      <PaymentMemoForm memo={memo} />
    </Section>
  );
}
