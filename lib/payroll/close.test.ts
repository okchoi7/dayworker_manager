import { describe, expect, it } from "vitest";

import { recalcWorkerIds } from "./close";

const row = (workerId: string, state: "not_calculated" | "current" | "stale" | "manual") => ({
  workerId,
  state,
});

describe("recalcWorkerIds", () => {
  it("미계산과 재계산 필요만 막고 계산됨과 수기 수정은 통과한다", () => {
    const rows = [
      row("a", "not_calculated"),
      row("b", "stale"),
      row("c", "current"),
      row("d", "manual"),
    ];
    expect(recalcWorkerIds(rows, [])).toEqual(["a", "b"]);
  });

  it("급여에 반영하지 않은 근무 건이 있으면 수기 수정 근로자도 막는다", () => {
    const shifts = [
      { workerId: "d", status: "hours_entered" as const },
      { workerId: "d", status: "hours_entered" as const },
      { workerId: "c", status: "calculated" as const },
    ];
    expect(recalcWorkerIds([row("c", "current"), row("d", "manual")], shifts)).toEqual(["d"]);
  });
});
