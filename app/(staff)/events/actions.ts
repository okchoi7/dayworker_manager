"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import type { z } from "zod";

import type { ActionResult } from "@/lib/actions/result";
import { invalidInput, requireActor } from "@/lib/auth/admin-action";
import * as events from "@/lib/events/service";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/types/database";
import {
  eventSchema,
  eventStatusSchema,
  reissueQrSchema,
  updateEventSchema,
} from "@/lib/validation/event";

/** banquet/admin 확인 -> 입력 검증 -> 로그인 사용자 클라이언트(RLS)로 실행 -> 화면 갱신 */
async function run<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  write: (client: SupabaseClient<Database>, data: z.output<S>) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const actor = await requireActor("admin", "banquet");
  if (!actor.ok) return actor;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const result = await write(await createClient(), parsed.data);
  // 충돌은 화면이 낡았다는 뜻이므로 함께 갱신한다.
  if (result.ok || result.error.code === "CONFLICT") refresh();
  return result;
}

export async function createEvent(input: unknown) {
  return run(eventSchema, input, events.createEvent);
}

export async function updateEvent(input: unknown) {
  return run(updateEventSchema, input, events.updateEvent);
}

export async function changeEventStatus(input: unknown) {
  return run(eventStatusSchema, input, events.changeEventStatus);
}

export async function reissueQrToken(input: unknown) {
  return run(reissueQrSchema, input, events.reissueQrToken);
}
