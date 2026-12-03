import "server-only";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { findEventByToken, type TokenEvent } from "@/lib/events/public";
import { createServiceClient } from "@/lib/supabase/service";

import { COMPLETED_VIEW_TTL_SECONDS, SESSION_TTL_SECONDS } from "./constants";
import { signSubmitSession, verifySubmitSession, type SubmitSession } from "./session-token";
import { canEnter, currentStep, type SubmitStep } from "./steps";

// 제출 세션의 쿠키와 단계 확인. "use server" 파일이 아니므로 브라우저가 직접 호출할 수 없다.
// 쿠키 쓰기(issue/advance/complete/end)는 Server Action 안에서만 가능하다.

const COOKIE_NAME = "submit_session";

export type SessionRejection = "invalid" | "not_open" | "closed" | "date_mismatch" | "expired";

export type SubmitState =
  | { ok: true; session: SubmitSession; current: SubmitStep }
  | { ok: false; reason: SessionRejection };

async function readSession(): Promise<SubmitSession | null> {
  return verifySubmitSession((await cookies()).get(COOKIE_NAME)?.value);
}

function cookieOptions(token: string, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    // QR 주소별로 분리한다. 토큰을 재발급하면 이전 쿠키는 전송되지 않는다.
    path: `/w/${token}`,
    maxAge,
  };
}

async function writeSession(token: string, session: SubmitSession): Promise<void> {
  const maxAge = Math.max(0, session.exp - Math.floor(Date.now() / 1000));
  (await cookies()).set(COOKIE_NAME, signSubmitSession(session), cookieOptions(token, maxAge));
}

/** 새 세션 쿠키를 발급한다. 접수 가능 여부와 횟수 제한은 호출자가 먼저 확인한다. */
export async function issueSubmitSession(token: string, eventId: string): Promise<void> {
  await writeSession(token, {
    v: 1,
    eid: eventId,
    sid: randomUUID(),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  });
}

/**
 * 인적사항 제출(Task 011)이 pending 근무 건을 만든 뒤 세션에 연결한다.
 * 만료 시각은 늘리지 않는다(pending 폐기 시간이 세션보다 길다는 전제). 세션이 없으면 false.
 */
export async function advanceSubmitSession(token: string, shiftId: string): Promise<boolean> {
  const session = await readSession();
  if (!session) return false;
  await writeSession(token, { ...session, shiftId });
  return true;
}

/**
 * 서명을 마친 세션의 만료를 지금부터 열람 시간만큼으로 다시 정한다(남은 시간보다 길거나 짧을 수 있다).
 * 근무 건이 연결된 세션이 없으면 아무것도 하지 않는다.
 */
export async function completeSubmitSession(token: string): Promise<void> {
  const session = await readSession();
  if (!session?.shiftId) return;
  const exp = Math.floor(Date.now() / 1000) + COMPLETED_VIEW_TTL_SECONDS;
  await writeSession(token, { ...session, exp });
}

/** 세션 쿠키를 지운다. 지워도 되는 상태인지는 호출자가 확인한다. */
export async function endSubmitSession(token: string): Promise<void> {
  // 발급할 때와 path 가 같아야 지워진다.
  (await cookies()).set(COOKIE_NAME, "", cookieOptions(token, 0));
}

/**
 * 세션과 DB 상태로 지금 단계를 판정한다. 행사 오픈 여부는 매번 확인하되, 제출을 마친 세션은
 * 행사가 끝나도 완료 화면을 볼 수 있다. 근무일은 세션을 발급할 때만 확인한다. 조회 실패는 throw.
 */
export async function readSubmitState(token: string, event: TokenEvent | null): Promise<SubmitState> {
  if (!event) return { ok: false, reason: "invalid" };

  const session = await readSession();
  if (!session || session.eid !== event.id) return { ok: false, reason: "expired" };

  let shift: Parameters<typeof currentStep>[0] = { hasConsent: false };
  if (session.shiftId) {
    const found = await readShift(session.shiftId, event.id);
    if (!found) return { ok: false, reason: "expired" };
    shift = found;
  }
  const current = currentStep(shift);

  if (current !== "done" && event.status !== "open") {
    return { ok: false, reason: event.status === "draft" ? "not_open" : "closed" };
  }
  return { ok: true, session, current };
}

/** 폐기됐거나 다른 행사의 건이면 null. */
async function readShift(shiftId: string, eventId: string) {
  const client = createServiceClient();
  const [shift, consent] = await Promise.all([
    client.from("shifts").select("event_id, status").eq("id", shiftId).maybeSingle(),
    client.from("consents").select("id").eq("shift_id", shiftId).maybeSingle(),
  ]);
  if (shift.error || consent.error) throw new Error("제출 상태를 확인하지 못했습니다.");
  if (!shift.data || shift.data.event_id !== eventId) return null;
  return { shiftStatus: shift.data.status, hasConsent: consent.data !== null };
}

export type StepAccess =
  | { ok: true; eventId: string; sid: string; shiftId?: string }
  | { ok: false; reason: SessionRejection };

/**
 * 단계 화면과 단계별 Server Action 의 진입 확인. 건너뛰려 하면 지금 단계로 redirect 한다.
 * redirect 는 예외로 동작하므로 이 호출을 try/catch 로 감싸면 unstable_rethrow 가 필요하다.
 */
export async function requireSubmitSession(token: string, step: SubmitStep): Promise<StepAccess> {
  const state = await readSubmitState(token, await findEventByToken(token));
  if (!state.ok) return state;
  if (!canEnter(step, state.current)) redirect(`/w/${token}/${state.current}`);

  const { eid, sid, shiftId } = state.session;
  return { ok: true, eventId: eid, sid, shiftId };
}
