// 상태 enum과 전환 규칙 (PRD 7장)

export const EVENT_STATUSES = ["draft", "open", "closed"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: "작성중",
  open: "QR 오픈",
  closed: "종료",
};
/** 허용되는 행사 상태 전환 (closed → open 재오픈 허용) */
export const EVENT_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  draft: ["open"],
  open: ["closed"],
  closed: ["open"],
};
export function canTransitionEvent(from: EventStatus, to: EventStatus): boolean {
  return EVENT_TRANSITIONS[from].includes(to);
}

export const SHIFT_STATUSES = ["pending", "submitted", "hours_entered", "calculated"] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];
export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  pending: "임시",
  submitted: "제출됨",
  hours_entered: "시간 입력됨",
  calculated: "급여 반영됨",
};

export const PAYROLL_WEEK_STATUSES = ["none", "draft", "closed"] as const;
export type PayrollWeekStatus = (typeof PAYROLL_WEEK_STATUSES)[number];
export const PAYROLL_WEEK_STATUS_LABELS: Record<PayrollWeekStatus, string> = {
  none: "미계산",
  draft: "작성중",
  closed: "마감",
};

export const MESSAGE_STATUSES = ["pending", "success", "failed"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = {
  pending: "대기",
  success: "성공",
  failed: "실패",
};
