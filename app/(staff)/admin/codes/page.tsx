import { connection } from "next/server";
import { z } from "zod";

import { Forbidden } from "@/components/auth/forbidden";
import {
  BankSection,
  HolidaySection,
  InsuranceRateSection,
  RateLookup,
  SettingsSection,
  WageRateSection,
} from "@/components/staff/codes/code-sections";
import { requireRole } from "@/lib/auth/guards";
import { loadCodes } from "@/lib/codes/queries";
import { getInsuranceRateAt, getWageRateAt, todayInSeoul } from "@/lib/codes/rates";
import { createClient } from "@/lib/supabase/server";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const session = await requireRole("admin");
  if (!session) return <Forbidden />;

  // 현재 시각은 요청 시점에만 읽는다(cacheComponents).
  await connection();
  const today = todayInSeoul();
  const requested = z.iso.date().safeParse((await searchParams).date);
  const date = requested.success ? requested.data : today;

  const client = await createClient();
  const [codes, wage, insuranceRate] = await Promise.all([
    loadCodes(client).catch(() => null),
    getWageRateAt(client, date).catch(() => null),
    getInsuranceRateAt(client, date).catch(() => null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">코드 관리</h1>
      <RateLookup date={date} wage={wage} insuranceRate={insuranceRate} />
      {codes ? (
        <>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <WageRateSection rows={codes.wages} today={today} />
            <InsuranceRateSection rows={codes.insurances} today={today} />
            <BankSection rows={codes.banks} />
            <HolidaySection rows={codes.holidays} />
          </div>
          <SettingsSection employer={codes.employer} memo={codes.memo} />
        </>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          코드 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}
