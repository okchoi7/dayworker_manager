import "server-only";

import { randomUUID } from "node:crypto";

import { WORKER_NOTICES } from "@/components/worker/notices";
import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { todayInSeoul } from "@/lib/codes/rates";
import { createServiceClient } from "@/lib/supabase/service";
import type { ConsentTemplateRow } from "@/lib/types/database";
import type { ConsentSubmit } from "@/lib/validation/consent";

import { checkItemResults } from "./consent-items";
import { decodeSignature } from "./signature";

// 개인정보 동의 저장. 서명 이미지를 비공개 버킷에 올린 뒤 record_consent 로 이력을 남긴다
// (20260101001200_consent_submit.sql). 서명, IP, user agent 는 로그에 남기지 않는다.

type Client = ReturnType<typeof createServiceClient>;

export type ConsentTemplate = Pick<ConsentTemplateRow, "id" | "version" | "body" | "items">;

const BUCKET = "signatures";
const INTERNAL_MESSAGE = "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.";

const templateChanged = () =>
  fail("CONFLICT", "동의서가 변경되었습니다. 화면을 새로 고쳐 다시 확인해 주세요.");

/** record_consent 가 거부한 경우. 저장되지 않은 것이 확실하다. */
const REJECTIONS = {
  EVENT_NOT_OPEN: () => fail("INVALID_STATE", "지금은 신청할 수 없습니다. 담당자에게 문의해 주세요."),
  SHIFT_NOT_FOUND: () => fail("INVALID_STATE", WORKER_NOTICES.expired),
  TEMPLATE_CHANGED: templateChanged,
};

/**
 * 지금 받아야 하는 동의서: 적용일이 지난 것 중 가장 높은 version. 없으면 null, 조회 실패는 throw.
 * record_consent 의 판정과 같아야 한다.
 */
export async function getActiveConsentTemplate(): Promise<ConsentTemplate | null> {
  const { data, error } = await createServiceClient()
    .from("consent_templates")
    .select("id, version, body, items")
    .lte("effective_from", todayInSeoul())
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("동의서를 조회하지 못했습니다.");
  return data;
}

/** 이 근무 건에 이미 동의 기록이 있는지. 조회 실패는 throw. */
export async function hasConsent(shiftId: string): Promise<boolean> {
  const { data, error } = await createServiceClient()
    .from("consents")
    .select("id")
    .eq("shift_id", shiftId)
    .maybeSingle();
  if (error) throw new Error("동의 상태를 확인하지 못했습니다.");
  return data !== null;
}

/** 이미 동의한 근무 건이면 기존 기록을 두고 성공으로 본다. */
export async function saveConsent(params: {
  eventId: string;
  shiftId: string;
  input: ConsentSubmit;
  ip: string;
  userAgent: string | null;
}): Promise<ActionResult> {
  const { eventId, shiftId, input, ip, userAgent } = params;

  const template = await getActiveConsentTemplate();
  if (!template) throw new Error("활성 동의서가 없습니다.");
  if (template.id !== input.templateId) return templateChanged();

  if (!checkItemResults(template.items, input.itemResults)) {
    return fail("VALIDATION", "입력값을 확인해 주세요.", {
      itemResults: ["필수 항목에 모두 동의해야 진행할 수 있습니다."],
    });
  }
  const image = decodeSignature(input.signature);
  if (!image) {
    return fail("VALIDATION", "입력값을 확인해 주세요.", {
      signature: ["서명을 지우고 다시 입력해 주세요."],
    });
  }

  const client = createServiceClient();
  // 경로에는 개인정보를 넣지 않는다.
  const path = `consent/${eventId}/${randomUUID()}.png`;
  const uploaded = await client.storage
    .from(BUCKET)
    .upload(path, image, { contentType: "image/png" });
  if (uploaded.error) {
    console.error("서명 파일 저장 실패");
    return fail("INTERNAL", INTERNAL_MESSAGE);
  }

  const { data, error } = await client.rpc("record_consent", {
    p_shift_id: shiftId,
    p_event_id: eventId,
    p_template_id: template.id,
    p_item_results: input.itemResults,
    p_ip: ip === "unknown" ? null : ip.slice(0, 64),
    p_user_agent: userAgent?.slice(0, 500) || null,
    p_signature_path: path,
  });

  if (error) {
    if (Object.hasOwn(REJECTIONS, error.message)) {
      await removeSignature(client, path);
      return REJECTIONS[error.message as keyof typeof REJECTIONS]();
    }
    console.error("동의 저장 실패:", error.code || "알 수 없는 오류");
    // 응답만 잃고 저장은 됐을 수 있으므로, 기록이 없다고 확인한 때만 파일을 지운다.
    await removeUnreferenced(client, path);
    return fail("INTERNAL", INTERNAL_MESSAGE);
  }

  if (data === "exists") await removeSignature(client, path);
  return ok();
}

async function removeUnreferenced(client: Client, path: string) {
  const { data, error } = await client
    .from("consents")
    .select("id")
    .eq("signature_path", path)
    .maybeSingle();
  if (!error && !data) await removeSignature(client, path);
}

/** 삭제에 실패해도 제출 결과는 바꾸지 않는다. */
async function removeSignature(client: Client, path: string) {
  const { error } = await client.storage.from(BUCKET).remove([path]);
  if (error) console.error("쓰지 않는 서명 파일을 지우지 못했습니다.");
}
