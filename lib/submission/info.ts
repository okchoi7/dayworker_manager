import "server-only";

import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { encryptPii } from "@/lib/security/crypto";
import { hashRrn } from "@/lib/security/hash";
import { normalizeRrn } from "@/lib/security/rrn";
import { createServiceClient } from "@/lib/supabase/service";
import type { WorkerInput } from "@/lib/validation/worker-input";

import { toPlannedRange } from "./planned-time";

// 인적사항 저장. 주민번호와 계좌번호는 여기서 암호화하며 평문은 DB 로 보내지 않는다.
// 확인과 쓰기는 submit_worker_info 함수가 한 트랜잭션에서 처리한다(20260101001100_worker_info_submit.sql).

type Client = ReturnType<typeof createServiceClient>;
type DbError = { message: string; code?: string };

const INTERNAL_MESSAGE = "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.";

function dbFailure(error: DbError) {
  switch (error.message) {
    case "EVENT_NOT_OPEN":
    case "EVENT_DATE_MISMATCH":
      return fail("INVALID_STATE", "지금은 신청할 수 없습니다. 담당자에게 문의해 주세요.");
    case "ALREADY_SUBMITTED":
      return fail("CONFLICT", "이미 이 행사에 제출한 정보가 있습니다. 담당자에게 문의해 주세요.");
    // 어떤 값이 다른지는 알려 주지 않는다.
    case "WORKER_NAME_MISMATCH":
      return fail("CONFLICT", "입력한 정보를 확인할 수 없습니다. 담당자에게 문의해 주세요.");
    case "BANK_UNAVAILABLE":
      return fail("VALIDATION", "입력값을 확인해 주세요.", {
        bankId: ["은행을 다시 선택해 주세요."],
      });
    case "INVALID_PLANNED_TIME":
      return fail("VALIDATION", "입력값을 확인해 주세요.", {
        plannedEnd: ["근무시간을 다시 선택해 주세요."],
      });
  }
  // 오류 메시지에는 입력값이 섞일 수 있으므로 코드만 남긴다.
  console.error("인적사항 저장 실패:", error.code ?? "알 수 없는 오류");
  return fail("INTERNAL", INTERNAL_MESSAGE);
}

export async function saveWorkerInfo(params: {
  eventId: string;
  /** 행사일 YYYY-MM-DD */
  workDate: string;
  /** 이 세션이 앞서 만든 근무 건. 있으면 교체한다. */
  prevShiftId?: string;
  input: WorkerInput;
}): Promise<ActionResult<{ shiftId: string }>> {
  const { eventId, workDate, prevShiftId, input } = params;
  const rrn = normalizeRrn(input.rrn);
  if (!rrn) return fail("VALIDATION", "입력값을 확인해 주세요.");

  const planned = toPlannedRange(workDate, input.plannedStart, input.plannedEnd);
  const client = createServiceClient();
  const { data, error } = await client.rpc("submit_worker_info", {
    p_event_id: eventId,
    p_work_date: workDate,
    p_planned_start: planned.start,
    p_planned_end: planned.end,
    p_prev_shift_id: prevShiftId ?? null,
    p_rrn_hash: hashRrn(rrn),
    p_rrn_enc: encryptPii(rrn, "rrn"),
    p_name: input.name,
    p_phone: input.phone,
    p_bank_id: input.bankId,
    p_account_enc: encryptPii(input.accountNumber, "account"),
  });
  if (error) return dbFailure(error);

  await removeSignatures(client, data.signature_paths);
  return ok({ shiftId: data.shift_id });
}

/** 교체된 건의 서명 이미지 삭제. 근무 건은 이미 저장됐으므로 실패해도 제출은 성공이다. */
async function removeSignatures(client: Client, paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await client.storage.from("signatures").remove(paths);
  if (error) console.error(`교체한 건의 서명 파일 ${paths.length}개를 지우지 못했습니다.`);
}
