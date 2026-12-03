import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/types/database";
import { employerInfoSchema, type EmployerInfoInput } from "@/lib/validation/code";

type Client = SupabaseClient<Database>;

/** 코드 관리 화면에 필요한 전체 목록. 하나라도 실패하면 throw. */
export async function loadCodes(client: Client) {
  const [wages, insurances, banks, holidays, settings] = await Promise.all([
    client.from("wage_rates").select("*").order("effective_from", { ascending: false }),
    client.from("insurance_rates").select("*").order("effective_from", { ascending: false }),
    client.from("banks").select("*").order("code"),
    client.from("public_holidays").select("*").order("holiday_date", { ascending: false }),
    client.from("app_settings").select("key, value").in("key", ["employer_info", "payment_memo"]),
  ]);
  if (wages.error || insurances.error || banks.error || holidays.error || settings.error) {
    throw new Error("코드 정보를 불러오지 못했습니다.");
  }

  const values = new Map(settings.data.map((row) => [row.key, row.value]));
  const employer = employerInfoSchema.safeParse(values.get("employer_info"));
  const memo = values.get("payment_memo");
  const emptyEmployer: EmployerInfoInput = { name: "", representative: "", address: "" };

  return {
    wages: wages.data,
    insurances: insurances.data,
    banks: banks.data,
    holidays: holidays.data,
    employer: employer.success ? employer.data : emptyEmployer,
    memo: typeof memo === "string" ? memo : "",
  };
}
