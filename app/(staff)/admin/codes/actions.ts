"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import type { z } from "zod";

import type { ActionResult } from "@/lib/actions/result";
import { invalidInput, requireAdminActor } from "@/lib/auth/admin-action";
import * as codes from "@/lib/codes/service";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/types/database";
import {
  createBankSchema,
  deleteHolidaySchema,
  deleteRateSchema,
  employerInfoSchema,
  holidaySchema,
  insuranceRateSchema,
  paymentMemoSchema,
  updateBankSchema,
  wageRateSchema,
} from "@/lib/validation/code";

/** admin 확인 -> 입력 검증 -> 로그인 사용자 클라이언트(RLS)로 실행 -> 성공 시 화면 갱신 */
async function run<S extends z.ZodType>(
  schema: S,
  input: unknown,
  write: (client: SupabaseClient<Database>, data: z.output<S>) => Promise<ActionResult>,
): Promise<ActionResult> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const result = await write(await createClient(), parsed.data);
  if (result.ok) refresh();
  return result;
}

export async function createWageRate(input: unknown) {
  return run(wageRateSchema, input, codes.createWageRate);
}

export async function createInsuranceRate(input: unknown) {
  return run(insuranceRateSchema, input, codes.createInsuranceRate);
}

export async function deleteRate(input: unknown) {
  return run(deleteRateSchema, input, codes.deleteRate);
}

export async function createBank(input: unknown) {
  return run(createBankSchema, input, codes.createBank);
}

export async function updateBank(input: unknown) {
  return run(updateBankSchema, input, codes.updateBank);
}

export async function createHoliday(input: unknown) {
  return run(holidaySchema, input, codes.createHoliday);
}

export async function deleteHoliday(input: unknown) {
  return run(deleteHolidaySchema, input, codes.deleteHoliday);
}

export async function updateEmployerInfo(input: unknown) {
  return run(employerInfoSchema, input, codes.updateEmployerInfo);
}

export async function updatePaymentMemo(input: unknown) {
  return run(paymentMemoSchema, input, codes.updatePaymentMemo);
}
