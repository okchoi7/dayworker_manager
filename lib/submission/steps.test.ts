import { describe, expect, it } from "vitest";

import { canEnter, currentStep, SUBMIT_STEPS } from "./steps";

describe("currentStep", () => {
  it.each([
    [undefined, false, "info"],
    ["pending", false, "consent"],
    ["pending", true, "contract"],
    ["submitted", true, "done"],
    ["hours_entered", true, "done"],
    ["calculated", true, "done"],
  ] as const)("shift=%s consent=%s -> %s", (shiftStatus, hasConsent, step) => {
    expect(currentStep({ shiftStatus, hasConsent })).toBe(step);
  });
});

describe("canEnter", () => {
  // 현재 단계별로 열 수 있는 화면
  const allowed = {
    info: ["info"],
    consent: ["info", "consent"],
    contract: ["info", "consent", "contract"],
    done: ["done"],
  } as const;

  it.each(SUBMIT_STEPS)("현재 %s", (current) => {
    expect(SUBMIT_STEPS.filter((step) => canEnter(step, current))).toEqual(allowed[current]);
  });
});
