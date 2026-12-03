import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import type { Database, Json } from "@/lib/types/database";
import type {
  CreateBankInput,
  DeleteHolidayInput,
  DeleteRateInput,
  EmployerInfoInput,
  HolidayInput,
  InsuranceRateInput,
  PaymentMemoInput,
  UpdateBankInput,
  WageRateInput,
} from "@/lib/validation/code";

// 코드 관리 쓰기. client는 로그인한 admin의 클라이언트이며 RLS가 적용된다.
// 마감 기간 보호, created_by, 감사 로그는 DB 트리거가 처리한다(20260101000600_code_admin.sql).

type Client = SupabaseClient<Database>;
type DbError = { message: string; code?: string };

/** 퍼센트(소수 3자리 이하)를 저장용 비율(numeric(6,5))로 바꾼다. */
export function percentToRate(percent: number): number {
  return Math.round(percent * 1000) / 100000;
}

function dbFailure(error: DbError, duplicate?: { field: string; message: string }) {
  switch (error.message) {
    case "RATE_IN_CLOSED_PERIOD":
      return fail("LOCKED", "마감된 기간에 해당하는 적용일은 등록하거나 삭제할 수 없습니다.");
    case "PAYROLL_WEEK_CLOSED":
      return fail("LOCKED", "마감된 주차의 날짜는 변경할 수 없습니다.");
    case "RATE_BEFORE_BASE":
      return fail("CONFLICT", "가장 이른 적용일보다 앞선 날짜는 등록할 수 없습니다.");
    case "BASE_RATE_REQUIRED":
      return fail("CONFLICT", "가장 이른 기준값은 삭제할 수 없습니다.");
    case "BANK_CODE_IMMUTABLE":
      return fail("CONFLICT", "은행 코드는 변경할 수 없습니다.");
  }
  if (error.code === "23505" && duplicate) {
    return fail("CONFLICT", duplicate.message, { [duplicate.field]: [duplicate.message] });
  }
  if (error.code === "42501") return fail("FORBIDDEN", "권한이 없습니다.");
  return fail("INTERNAL", "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

/** update/delete 결과. RLS나 없는 id는 오류 없이 0건이므로 영향 행을 확인한다. */
function affected(result: { data: unknown[] | null; error: DbError | null }): ActionResult {
  if (result.error) return dbFailure(result.error);
  if (!result.data?.length) return fail("NOT_FOUND", "대상을 찾을 수 없습니다.");
  return ok();
}

const duplicateDate = { field: "effectiveFrom", message: "같은 적용일이 이미 등록되어 있습니다." };

export async function createWageRate(client: Client, input: WageRateInput): Promise<ActionResult> {
  const { error } = await client.from("wage_rates").insert({
    effective_from: input.effectiveFrom,
    hourly_wage: input.hourlyWage,
    created_by: null, // 트리거가 로그인 사용자로 채운다
  });
  return error ? dbFailure(error, duplicateDate) : ok();
}

export async function createInsuranceRate(
  client: Client,
  input: InsuranceRateInput,
): Promise<ActionResult> {
  const { error } = await client.from("insurance_rates").insert({
    effective_from: input.effectiveFrom,
    rate: percentToRate(input.ratePercent),
    created_by: null,
  });
  return error ? dbFailure(error, duplicateDate) : ok();
}

export async function deleteRate(client: Client, input: DeleteRateInput): Promise<ActionResult> {
  const table = input.kind === "wage" ? "wage_rates" : "insurance_rates";
  return affected(await client.from(table).delete().eq("id", input.id).select("id"));
}

export async function createBank(client: Client, input: CreateBankInput): Promise<ActionResult> {
  const { error } = await client
    .from("banks")
    .insert({ code: input.code, name: input.name, is_active: true });
  return error
    ? dbFailure(error, { field: "code", message: "이미 등록된 은행 코드입니다." })
    : ok();
}

export async function updateBank(client: Client, input: UpdateBankInput): Promise<ActionResult> {
  return affected(
    await client
      .from("banks")
      .update({ name: input.name, is_active: input.isActive })
      .eq("id", input.id)
      .select("id"),
  );
}

export async function createHoliday(client: Client, input: HolidayInput): Promise<ActionResult> {
  const { error } = await client
    .from("public_holidays")
    .insert({ holiday_date: input.holidayDate, name: input.name });
  return error
    ? dbFailure(error, { field: "holidayDate", message: "이미 등록된 공휴일입니다." })
    : ok();
}

export async function deleteHoliday(
  client: Client,
  input: DeleteHolidayInput,
): Promise<ActionResult> {
  return affected(await client.from("public_holidays").delete().eq("id", input.id).select("id"));
}

async function updateSetting(client: Client, key: string, value: Json): Promise<ActionResult> {
  return affected(await client.from("app_settings").update({ value }).eq("key", key).select("id"));
}

export function updateEmployerInfo(client: Client, input: EmployerInfoInput) {
  return updateSetting(client, "employer_info", {
    name: input.name,
    representative: input.representative,
    address: input.address,
  });
}

export function updatePaymentMemo(client: Client, input: PaymentMemoInput) {
  return updateSetting(client, "payment_memo", input.memo);
}
