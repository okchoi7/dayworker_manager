"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { fail, type ActionResult } from "@/lib/actions/result";
import { findEventByToken, judgeEntry } from "@/lib/events/public";
import { purgeExpiredPending } from "@/lib/submission/purge";
import { checkSubmitRate, getClientIp } from "@/lib/submission/rate-limit";
import { issueSubmitSession, readSubmitState } from "@/lib/submission/session";
import type { SubmitStep } from "@/lib/submission/steps";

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

function logError(label: string, error: unknown) {
  console.error(`${label}:`, error instanceof Error ? error.message : "알 수 없는 오류");
}
