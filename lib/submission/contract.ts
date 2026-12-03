import "server-only";

import { randomUUID } from "node:crypto";

import { WORKER_NOTICES } from "@/components/worker/notices";
import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { getWageRateAt, todayInSeoul } from "@/lib/codes/rates";
import { createServiceClient } from "@/lib/supabase/service";
import { employerInfoSchema } from "@/lib/validation/code";
import type { ContractSubmit } from "@/lib/validation/contract";

import { buildContractValues, hashContractBody, renderContractBody } from "./contract-body";
import { decodeSignature } from "./signature";
import { removeSignature, removeUnreferenced, SIGNATURE_BUCKET } from "./signature-storage";

// 계약서 생성, 서명 저장, 서명한 계약서 조회. 본문은 항상 서버가 DB 값으로 만들고, 저장은 sign_contract 가 한 트랜잭션으로
// 처리한다(20260101001300_contract_sign.sql). 본문, 이름, 서명은 로그에 남기지 않는다.
// 계약서에는 주민번호와 계좌번호를 넣지 않으므로 복호화하지 않는다.

export type ContractDraft = {
  templateId: string;
  body: string;
  bodyHash: string;
  /** 저장할 때 본문을 만든 뒤 바뀌지 않았는지 확인하는 값 */
  workPlace: string;
  workTask: string;
};

const INTERNAL_MESSAGE = "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.";
const LOAD_FAILED = "계약서를 만들 정보를 조회하지 못했습니다.";

const expired = () => fail("INVALID_STATE", WORKER_NOTICES.expired);
const contractChanged = () =>
  fail("CONFLICT", "계약서 내용이 변경되었습니다. 화면을 새로 고쳐 다시 확인해 주세요.");
const notOpen = () => fail("INVALID_STATE", "지금은 신청할 수 없습니다. 담당자에게 문의해 주세요.");

/** sign_contract 가 거부한 경우. 저장되지 않은 것이 확실하다. */
const REJECTIONS = {
  EVENT_NOT_OPEN: notOpen,
  EVENT_DATE_MISMATCH: notOpen,
  PAYROLL_WEEK_CLOSED: notOpen,
  SHIFT_NOT_FOUND: expired,
  CONTRACT_CHANGED: contractChanged,
  TEMPLATE_CHANGED: contractChanged,
  CONSENT_REQUIRED: () => fail("INVALID_STATE", "개인정보 동의를 먼저 해 주세요."),
  // 어떤 값이 다른지는 알려 주지 않는다.
  WORKER_NAME_MISMATCH: () =>
    fail("CONFLICT", "입력한 정보를 확인할 수 없습니다. 담당자에게 문의해 주세요."),
};

/**
 * 이 근무 건의 계약서. 근무 건이나 임시 입력값이 없으면(교체, 폐기, 서명 완료) null.
 * 조회에 실패하거나 계약에 필요한 기준값이 없으면 throw 한다(기본값으로 대체하지 않는다).
 */
export async function buildContractDraft(params: {
  eventId: string;
  shiftId: string;
}): Promise<ContractDraft | null> {
  const { eventId, shiftId } = params;
  const client = createServiceClient();

  const [event, shift, draft, template, setting] = await Promise.all([
    client.from("events").select("work_place, work_task").eq("id", eventId).maybeSingle(),
    client
      .from("shifts")
      .select("work_date, planned_start, planned_end")
      .eq("id", shiftId)
      .eq("event_id", eventId)
      .maybeSingle(),
    client.from("shift_worker_drafts").select("name").eq("shift_id", shiftId).maybeSingle(),
    // sign_contract 의 활성 양식 판정과 같아야 한다.
    client
      .from("contract_templates")
      .select("id, body")
      .lte("effective_from", todayInSeoul())
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
    client.from("app_settings").select("value").eq("key", "employer_info").maybeSingle(),
  ]);
  if (event.error || shift.error || draft.error || template.error || setting.error) {
    throw new Error(LOAD_FAILED);
  }
  if (!shift.data || !draft.data) return null;

  const employer = employerInfoSchema.safeParse(setting.data?.value);
  if (!event.data || !template.data || !employer.success) {
    throw new Error("계약서 양식이나 사업주 정보가 없습니다.");
  }

  const { work_place: workPlace, work_task: workTask } = event.data;
  const body = renderContractBody(
    template.data.body,
    buildContractValues({
      workerName: draft.data.name,
      workDate: shift.data.work_date,
      plannedStart: shift.data.planned_start,
      plannedEnd: shift.data.planned_end,
      workPlace,
      workTask,
      hourlyWage: await getWageRateAt(client, shift.data.work_date),
      employer: employer.data,
    }),
  );

  return {
    templateId: template.data.id,
    body,
    bodyHash: hashContractBody(body),
    workPlace,
    workTask,
  };
}

/** 이미 서명한 근무 건이면 기존 계약서를 두고 성공으로 본다. */
export async function saveContract(params: {
  eventId: string;
  shiftId: string;
  input: ContractSubmit;
}): Promise<ActionResult> {
  const { eventId, shiftId, input } = params;

  const draft = await buildContractDraft({ eventId, shiftId });
  // 서명을 마치면 임시 입력값이 지워진다. 겹쳐 눌린 요청은 여기로 온다.
  if (!draft) return (await hasContract(shiftId)) ? ok() : expired();
  // 근로자가 확인한 본문과 지금 만든 본문이 다르면 서명받지 않는다.
  if (draft.templateId !== input.templateId || draft.bodyHash !== input.bodyHash) {
    return contractChanged();
  }

  const image = decodeSignature(input.signature);
  if (!image) {
    return fail("VALIDATION", "입력값을 확인해 주세요.", {
      signature: ["서명을 지우고 다시 입력해 주세요."],
    });
  }

  const client = createServiceClient();
  // 경로에는 개인정보를 넣지 않는다.
  const path = `contract/${eventId}/${randomUUID()}.png`;
  const uploaded = await client.storage
    .from(SIGNATURE_BUCKET)
    .upload(path, image, { contentType: "image/png" });
  if (uploaded.error) {
    console.error("서명 파일 저장 실패");
    return fail("INTERNAL", INTERNAL_MESSAGE);
  }

  const { data, error } = await client.rpc("sign_contract", {
    p_shift_id: shiftId,
    p_event_id: eventId,
    p_template_id: draft.templateId,
    p_work_place: draft.workPlace,
    p_work_task: draft.workTask,
    p_body: draft.body,
    p_body_hash: draft.bodyHash,
    p_signature_path: path,
  });

  if (error) {
    if (Object.hasOwn(REJECTIONS, error.message)) {
      await removeSignature(client, path);
      return REJECTIONS[error.message as keyof typeof REJECTIONS]();
    }
    // 오류 메시지에는 본문이 섞일 수 있으므로 코드만 남긴다.
    console.error("계약 저장 실패:", error.code || "알 수 없는 오류");
    await removeUnreferenced(client, "contracts", path);
    return fail("INTERNAL", INTERNAL_MESSAGE);
  }

  if (data === "exists") await removeSignature(client, path);
  return ok();
}

export type SignedContract = {
  body: string;
  /** timestamptz 문자열 */
  signedAt: string;
  /** 서명 이미지. 따로 접근할 수 있는 주소를 만들지 않도록 data URL 로 넘긴다. */
  signatureDataUrl: string;
};

const SIGNED_LOAD_FAILED = "계약서를 조회하지 못했습니다.";

/**
 * 서명한 계약서. eventId 와 shiftId 는 서명된 제출 세션에서 온 값이어야 한다.
 * 이 행사의 근무 건이 아니거나 계약이 없으면 null. 조회 실패나 해시 불일치는 throw.
 */
export async function readSignedContract(params: {
  eventId: string;
  shiftId: string;
}): Promise<SignedContract | null> {
  const { eventId, shiftId } = params;
  const client = createServiceClient();

  const [shift, contract] = await Promise.all([
    client.from("shifts").select("id").eq("id", shiftId).eq("event_id", eventId).maybeSingle(),
    client
      .from("contracts")
      .select("body_snapshot, body_hash, signature_path, signed_at")
      .eq("shift_id", shiftId)
      .maybeSingle(),
  ]);
  if (shift.error || contract.error) throw new Error(SIGNED_LOAD_FAILED);
  if (!shift.data || !contract.data) return null;

  const { body_snapshot: body, body_hash: hash, signature_path: path, signed_at } = contract.data;
  if (hashContractBody(body) !== hash) throw new Error("저장한 계약서의 해시가 일치하지 않습니다.");

  const image = await client.storage.from(SIGNATURE_BUCKET).download(path);
  if (image.error || !image.data) throw new Error(SIGNED_LOAD_FAILED);
  const base64 = Buffer.from(await image.data.arrayBuffer()).toString("base64");

  return { body, signedAt: signed_at, signatureDataUrl: `data:image/png;base64,${base64}` };
}

async function hasContract(shiftId: string): Promise<boolean> {
  const { data, error } = await createServiceClient()
    .from("contracts")
    .select("id")
    .eq("shift_id", shiftId)
    .maybeSingle();
  if (error) throw new Error("계약 상태를 확인하지 못했습니다.");
  return data !== null;
}
