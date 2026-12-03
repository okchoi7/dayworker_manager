import type { SessionRejection } from "@/lib/submission/session";

/** 근로자 화면의 접근 불가 안내. error 는 확인 자체에 실패한 경우다. */
export const WORKER_NOTICES: Record<SessionRejection | "error", string> = {
  invalid: "사용할 수 없는 QR입니다. 담당자에게 새 QR을 요청해 주세요.",
  not_open: "아직 접수를 시작하지 않았습니다. 담당자에게 문의해 주세요.",
  closed: "접수가 종료되었습니다.",
  date_mismatch: "근무일 당일에만 신청할 수 있습니다. 근무일이 맞는지 담당자에게 문의해 주세요.",
  expired: "진행 중인 신청이 없거나 시간이 지났습니다. 처음부터 다시 시작해 주세요.",
  error: "지금은 확인할 수 없습니다. 잠시 후 QR을 다시 찍어 주세요.",
};
