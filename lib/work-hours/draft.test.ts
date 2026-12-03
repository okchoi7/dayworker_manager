import { describe, expect, it } from "vitest";

import {
  draftError,
  draftWorkMinutes,
  EMPTY_DRAFT,
  formatDuration,
  isEmptyDraft,
  isSameDraft,
  plannedDraft,
  toDraft,
} from "./draft";

const draft = { start: "18:00", end: "02:00", breakText: "60" };

describe("draft", () => {
  it("저장값을 입력값으로 바꾼다", () => {
    expect(toDraft({ actualStart: null, actualEnd: null, breakMinutes: null })).toEqual(EMPTY_DRAFT);
    const saved = toDraft({ actualStart: "18:00", actualEnd: "02:00", breakMinutes: 60 });
    expect(isSameDraft(saved, draft)).toBe(true);
    // 휴게 0분은 미입력이 아니다.
    expect(toDraft({ actualStart: "18:00", actualEnd: "19:00", breakMinutes: 0 }).breakText).toBe("0");
    expect(isEmptyDraft({ ...EMPTY_DRAFT, breakText: "0" })).toBe(false);
  });

  it("완성된 입력은 합계를 낸다", () => {
    expect(draftError(draft)).toBeNull();
    expect(draftWorkMinutes(draft)).toBe(420);
  });

  it.each([
    ["일부 미입력", { breakText: "" }],
    ["같은 시각", { end: "18:00" }],
    ["소수", { breakText: "1.5" }],
    ["음수", { breakText: "-1" }],
    ["상한 초과", { breakText: "481", end: "17:30" }],
    ["총 시간 이상", { end: "19:00" }],
  ])("%s 은 합계 없이 사유를 알린다", (_, patch) => {
    expect(draftError({ ...draft, ...patch })).not.toBeNull();
    expect(draftWorkMinutes({ ...draft, ...patch })).toBeNull();
  });

  it("신청 시간과 기본 휴게를 채운다", () => {
    expect(plannedDraft({ plannedStart: "18:00", plannedEnd: "22:00" })).toEqual({
      start: "18:00",
      end: "22:00",
      breakText: "30",
    });
    expect(plannedDraft({ plannedStart: "18:00", plannedEnd: "02:00" }).breakText).toBe("60");
    expect(plannedDraft({ plannedStart: "18:00", plannedEnd: "18:30" }).breakText).toBe("0");
  });

  it.each([
    [30, "30분"],
    [420, "7시간"],
    [450, "7시간 30분"],
  ])("%i분 -> %s", (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});
