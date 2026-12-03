// 계약서 본문 생성 (순수 함수). 같은 입력은 항상 같은 본문과 해시가 되어야 한다.
// 화면에 보여 준 본문과 서명 때 다시 만든 본문을 해시로 비교하고, 저장한 본문의 변조 확인에도 쓴다.

import { createHash } from "node:crypto";

import { todayInSeoul } from "@/lib/codes/rates";

import { payDateFor } from "./pay-date";
import { calcContractHours } from "./work-hours";

export type ContractInput = {
  workerName: string;
  /** YYYY-MM-DD */
  workDate: string;
  /** timestamptz 문자열 */
  plannedStart: string;
  plannedEnd: string;
  workPlace: string;
  workTask: string;
  /** 근무일에 적용되는 시급(원) */
  hourlyWage: number;
  employer: { name: string; representative: string; address: string };
};

const PLACEHOLDER = /\{\{([a-z_]+)\}\}/;

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const slashDate = (date: string) => date.replaceAll("-", "/");

/** 계약서 템플릿의 {{항목}}에 넣을 값. */
export function buildContractValues(input: ContractInput): Record<string, string> {
  const start = new Date(input.plannedStart);
  const end = new Date(input.plannedEnd);
  const { breakMinutes, workMinutes } = calcContractHours(input.plannedStart, input.plannedEnd);
  const nextDay = todayInSeoul(end) !== todayInSeoul(start);

  return {
    employer_name: input.employer.name,
    employer_representative: input.employer.representative,
    employer_address: input.employer.address,
    worker_name: input.workerName,
    work_date: slashDate(input.workDate),
    start_time: clock.format(start),
    end_time: `${nextDay ? "익일 " : ""}${clock.format(end)}`,
    work_place: input.workPlace,
    work_task: input.workTask,
    hourly_wage: input.hourlyWage.toLocaleString("en-US"),
    pay_date: slashDate(payDateFor(input.workDate)),
    break_minutes: String(breakMinutes),
    work_hours: String(workMinutes / 60),
  };
}

/**
 * 템플릿의 {{항목}}을 값으로 바꾼다. 값이 없거나 형식이 잘못된 표시가 남으면 throw.
 * 한 번만 치환하므로 값에 든 중괄호는 그대로 남는다. 오류 메시지에 값은 넣지 않는다.
 */
export function renderContractBody(template: string, values: Record<string, string>): string {
  // 짝수 번째는 본문, 홀수 번째는 항목 이름이다.
  return template
    .split(new RegExp(PLACEHOLDER, "g"))
    .map((part, index) => {
      if (index % 2 === 0) {
        if (part.includes("{{") || part.includes("}}")) {
          throw new Error("계약서 템플릿의 항목 표시가 잘못되었습니다.");
        }
        return part;
      }
      if (!Object.hasOwn(values, part) || !values[part].trim()) {
        throw new Error(`계약서에 넣을 값이 없습니다: ${part}`);
      }
      return values[part];
    })
    .join("");
}

/** UTF-8 본문의 SHA-256 (hex 64자) */
export function hashContractBody(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}
