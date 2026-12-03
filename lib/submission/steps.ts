import type { ShiftStatus } from "@/lib/domain/status";

// 제출 단계 판정. 클라이언트가 보낸 값이 아니라 DB 상태만 근거로 한다.

export const SUBMIT_STEPS = ["info", "consent", "contract", "done"] as const;
export type SubmitStep = (typeof SUBMIT_STEPS)[number];

/** 지금 진행해야 하는 단계. shiftStatus 가 없으면 아직 근무 건이 없는 것이다. */
export function currentStep(state: { shiftStatus?: ShiftStatus; hasConsent: boolean }): SubmitStep {
  if (!state.shiftStatus) return "info";
  if (state.shiftStatus !== "pending") return "done";
  return state.hasConsent ? "contract" : "consent";
}

/** 앞 단계로 돌아가는 것은 허용하고 건너뛰기는 막는다. 제출을 마치면 완료 화면만 열린다. */
export function canEnter(requested: SubmitStep, current: SubmitStep): boolean {
  if (current === "done") return requested === "done";
  return SUBMIT_STEPS.indexOf(requested) <= SUBMIT_STEPS.indexOf(current);
}
