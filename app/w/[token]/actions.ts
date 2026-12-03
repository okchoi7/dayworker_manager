"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { WORKER_NOTICES } from "@/components/worker/notices";
import { fail, ok, type ActionResult } from "@/lib/actions/result";
import { findEventByToken, judgeEntry } from "@/lib/events/public";
import { saveConsent } from "@/lib/submission/consent";
import { saveContract } from "@/lib/submission/contract";
import { saveWorkerInfo } from "@/lib/submission/info";
import { purgeExpiredPending } from "@/lib/submission/purge";
import {
  checkConsentSubmitRate,
  checkContractSubmitRate,
  checkInfoSubmitRate,
  checkSubmitRate,
  getClientIp,
} from "@/lib/submission/rate-limit";
import {
  advanceSubmitSession,
  completeSubmitSession,
  endSubmitSession,
  issueSubmitSession,
  readSubmitState,
  requireSubmitSession,
} from "@/lib/submission/session";
import type { SubmitStep } from "@/lib/submission/steps";
import { consentSubmitSchema } from "@/lib/validation/consent";
import { contractSubmitSchema } from "@/lib/validation/contract";
import { workerInputSchema } from "@/lib/validation/worker-input";

// 비로그인 근로자용. 직원 인증과 무관하며 QR 토큰이 유일한 접근 근거다.

/** 접수 가능 확인 -> 진행 중인 세션 재사용 -> 횟수 제한 -> 세션 발급 -> 첫 단계로 이동 */
export async function startSubmission(token: string): Promise<ActionResult> {
  let step: SubmitStep = "info";
  try {
    if (typeof token !== "string") return fail("INVALID_STATE", "사용할 수 없는 QR입니다.");

    const event = await findEventByToken(token);
    if (!event || judgeEntry(event).state !== "ready") {
      return fail("INVALID_STATE", "지금은 신청할 수 없습니다. 화면을 새로 고쳐 확인해 주세요.");
    }

    const state = await readSubmitState(token, event);
    // 제출을 마친 세션은 재사용하지 않는다(같은 휴대폰으로 다음 사람이 신청할 수 있게).
    if (state.ok && state.current !== "done") {
      step = state.current;
    } else {
      const allowed = await checkSubmitRate(getClientIp(await headers()), event.id);
      if (!allowed) {
        return fail("RATE_LIMITED", "접속 시도가 많습니다. 잠시 후 다시 눌러 주세요.");
      }
      await issueSubmitSession(token, event.id);
      after(async () => {
        await purgeExpiredPending().catch((error: unknown) => logError("만료 건 정리 실패", error));
      });
    }
  } catch (error) {
    // 토큰과 쿠키 값은 남기지 않는다.
    logError("신청 시작 실패", error);
    return fail("INTERNAL", "지금은 시작할 수 없습니다. 잠시 후 다시 눌러 주세요.");
  }
  redirect(`/w/${token}/${step}`);
}

/**
 * 인적사항 제출: 세션 확인 -> 횟수 제한 -> 재검증 -> 저장 -> 세션에 근무 건 연결.
 * 근무일은 입력받지 않고 행사일을 쓴다. 근무 건 id 와 입력값은 응답에 넣지 않는다.
 */
export async function submitWorkerInfo(token: string, input: unknown): Promise<ActionResult> {
  const expired = () => fail("INVALID_STATE", WORKER_NOTICES.expired);
  try {
    if (typeof token !== "string") return expired();

    const access = await requireSubmitSession(token, "info");
    if (!access.ok) return fail("INVALID_STATE", WORKER_NOTICES[access.reason]);

    const ip = getClientIp(await headers());
    if (!(await checkInfoSubmitRate(ip, access.eventId, access.sid))) {
      return fail("RATE_LIMITED", "제출 시도가 많습니다. 잠시 후 다시 눌러 주세요.");
    }

    const parsed = workerInputSchema.safeParse(input);
    if (!parsed.success) {
      return fail("VALIDATION", "입력값을 확인해 주세요.", z.flattenError(parsed.error).fieldErrors);
    }

    const event = await findEventByToken(token);
    if (!event) return fail("INVALID_STATE", WORKER_NOTICES.invalid);

    const saved = await saveWorkerInfo({
      eventId: access.eventId,
      workDate: event.eventDate,
      prevShiftId: access.shiftId,
      input: parsed.data,
    });
    if (!saved.ok) return saved;

    return (await advanceSubmitSession(token, saved.data.shiftId)) ? ok() : expired();
  } catch (error) {
    unstable_rethrow(error); // 단계 redirect 는 그대로 통과시킨다.
    logError("인적사항 제출 실패", error);
    return fail("INTERNAL", "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

/** 개인정보 동의 제출: 세션 확인 -> 횟수 제한 -> 재검증 -> 서명과 동의 이력 저장. */
export async function submitConsent(token: string, input: unknown): Promise<ActionResult> {
  const expired = () => fail("INVALID_STATE", WORKER_NOTICES.expired);
  try {
    if (typeof token !== "string") return expired();

    const access = await requireSubmitSession(token, "consent");
    if (!access.ok) return fail("INVALID_STATE", WORKER_NOTICES[access.reason]);
    if (!access.shiftId) return expired();

    const requestHeaders = await headers();
    const ip = getClientIp(requestHeaders);
    if (!(await checkConsentSubmitRate(ip, access.eventId, access.sid))) {
      return fail("RATE_LIMITED", "제출 시도가 많습니다. 잠시 후 다시 눌러 주세요.");
    }

    const parsed = consentSubmitSchema.safeParse(input);
    if (!parsed.success) {
      return fail("VALIDATION", "입력값을 확인해 주세요.", z.flattenError(parsed.error).fieldErrors);
    }

    const saved = await saveConsent({
      eventId: access.eventId,
      shiftId: access.shiftId,
      input: parsed.data,
      ip,
      userAgent: requestHeaders.get("user-agent"),
    });
    // 보존된 동의 폼이 뒤로 가기에 다시 나오지 않게 클라이언트의 화면 캐시를 갱신한다.
    if (saved.ok) refresh();
    return saved;
  } catch (error) {
    unstable_rethrow(error); // 단계 redirect 는 그대로 통과시킨다.
    logError("동의 제출 실패", error);
    return fail("INTERNAL", "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

/**
 * 근로계약 서명 제출: 세션 확인 -> 횟수 제한 -> 재검증 -> 계약서와 서명 저장.
 * 본문은 받지 않는다. 서버가 다시 만들어 화면에 보여 준 해시와 비교한다.
 */
export async function submitContract(token: string, input: unknown): Promise<ActionResult> {
  const expired = () => fail("INVALID_STATE", WORKER_NOTICES.expired);
  try {
    if (typeof token !== "string") return expired();

    const access = await requireSubmitSession(token, "contract");
    if (!access.ok) return fail("INVALID_STATE", WORKER_NOTICES[access.reason]);
    if (!access.shiftId) return expired();

    const ip = getClientIp(await headers());
    if (!(await checkContractSubmitRate(ip, access.eventId, access.sid))) {
      return fail("RATE_LIMITED", "제출 시도가 많습니다. 잠시 후 다시 눌러 주세요.");
    }

    const parsed = contractSubmitSchema.safeParse(input);
    if (!parsed.success) {
      return fail("VALIDATION", "입력값을 확인해 주세요.", z.flattenError(parsed.error).fieldErrors);
    }

    const saved = await saveContract({
      eventId: access.eventId,
      shiftId: access.shiftId,
      input: parsed.data,
    });
    if (saved.ok) {
      await completeSubmitSession(token);
      // 보존된 서명 폼이 뒤로 가기에 다시 나오지 않게 클라이언트의 화면 캐시를 갱신한다.
      refresh();
    }
    return saved;
  } catch (error) {
    unstable_rethrow(error); // 단계 redirect 는 그대로 통과시킨다.
    logError("계약 서명 제출 실패", error);
    return fail("INTERNAL", "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

/**
 * 완료 화면의 '확인 완료'. 제출을 마친 세션만 지운다. 그사이 같은 휴대폰에서 새 신청을 시작했다면
 * requireSubmitSession 이 그 단계로 redirect 하므로 새 세션은 남는다.
 */
export async function finishSubmission(token: string): Promise<ActionResult> {
  try {
    if (typeof token !== "string") return fail("INVALID_STATE", WORKER_NOTICES.expired);

    const access = await requireSubmitSession(token, "done");
    // 확인할 수 없는 세션은 이미 끝난 것으로 본다.
    if (access.ok) await endSubmitSession(token);
    return ok();
  } catch (error) {
    unstable_rethrow(error); // 단계 redirect 는 그대로 통과시킨다.
    logError("제출 세션 종료 실패", error);
    return fail("INTERNAL", "처리하지 못했습니다. 잠시 후 다시 눌러 주세요.");
  }
}

function logError(label: string, error: unknown) {
  console.error(`${label}:`, error instanceof Error ? error.message : "알 수 없는 오류");
}
