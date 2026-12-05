import type { AuditAction } from "@/lib/domain/audit";
import { isRole, ROLE_LABELS } from "@/lib/domain/roles";
import type { Json } from "@/lib/types/database";

// 감사 로그의 행위명과 meta 요약(순수 함수).
// meta 는 그대로 출력하지 않는다. 여기에 적은 키만, 정해진 형식의 값만 내보낸다.

export const ACTION_LABELS: Record<AuditAction, string> = {
  "pii.decrypt": "개인정보 복호화",
  "excel.download": "엑셀 다운로드",
  "contract.view": "계약서 열람",
  "payroll.edit": "급여 수정",
  "payroll.close": "급여 마감",
  "payroll.reopen": "급여 마감 취소",
  "user.role_change": "권한 변경",
  "user.deactivate": "계정 비활성화",
  "user.activate": "계정 재활성화",
  "user.create": "계정 등록",
  "code.change": "코드 변경",
  "event.qr_reissue": "QR 재발급",
};

export function actionLabel(action: string): string {
  return Object.hasOwn(ACTION_LABELS, action) ? ACTION_LABELS[action as AuditAction] : action;
}

export const CODE_TABLE_LABELS: Record<string, string> = {
  wage_rates: "시급",
  insurance_rates: "고용보험 요율",
  banks: "은행",
  public_holidays: "법정공휴일",
  app_settings: "설정값",
};

const SETTING_LABELS: Record<string, string> = {
  payment_memo: "입금계좌표시내용",
  employer_info: "사업주 정보",
};

type Fields = { [key: string]: Json | undefined };

const fields = (value: Json | undefined): Fields =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

type Format = (value: Json | undefined) => string | null;

const text: Format = (v) => (typeof v === "string" && v ? v : null);
const count =
  (unit: string): Format =>
  (v) =>
    typeof v === "number" ? `${v.toLocaleString("ko-KR")}${unit}` : null;
const plain: Format = (v) => (typeof v === "number" ? String(v) : null);
const yesNo: Format = (v) => (typeof v === "boolean" ? (v ? "예" : "아니오") : null);
const role: Format = (v) => (isRole(v) ? ROLE_LABELS[v] : null);

type Spec = readonly (readonly [key: string, label: string, format: Format])[];

const PAYROLL_FIELDS: Spec = [
  ["day_hours", "기본 시간", plain],
  ["night_hours", "야간 시간", plain],
  ["overtime_hours", "연장 시간", plain],
  ["holiday_hours", "휴일 시간", plain],
  ["base_pay", "기본급", count("원")],
  ["weekly_holiday_pay", "주휴수당", count("원")],
  ["night_pay", "야간수당", count("원")],
  ["overtime_pay", "연장수당", count("원")],
  ["holiday_pay", "휴일수당", count("원")],
  ["gross_pay", "총급여", count("원")],
  ["employment_insurance", "고용보험", count("원")],
  ["deduction", "예수금", count("원")],
  ["net_pay", "차인지급액", count("원")],
  ["applied_wage", "적용 시급", count("원")],
  ["applied_ins_rate", "적용 요율", plain],
  ["is_manually_edited", "수기 수정", yesNo],
];

// app_settings 의 value 는 넣지 않는다(사업주 정보 등 자유 입력값).
const CODE_FIELDS: Spec = [
  ["effective_from", "적용일", text],
  ["hourly_wage", "시급", count("원")],
  ["rate", "요율", plain],
  ["holiday_date", "공휴일", text],
  ["code", "은행 코드", text],
  ["name", "이름", text],
  ["is_active", "사용", yesNo],
];

const SUMMARY_FIELDS: Partial<Record<AuditAction, Spec>> = {
  "excel.download": [
    ["week_start", "주 시작일", text],
    ["headcount", "인원", count("명")],
    ["total_net_pay", "지급액 합계", count("원")],
  ],
  "payroll.close": [
    ["week_start", "주 시작일", text],
    ["headcount", "인원", count("명")],
    ["gross_total", "총급여 합계", count("원")],
    ["net_total", "지급액 합계", count("원")],
  ],
};

const pick = (source: Fields, spec: Spec): string[] =>
  spec.flatMap(([key, label, format]) => {
    const value = format(source[key]);
    return value === null ? [] : [`${label} ${value}`];
  });

/** 바뀐 항목만 "이름 이전 → 이후" */
const changes = (before: Fields, after: Fields, spec: Spec): string[] =>
  spec.flatMap(([key, label, format]) => {
    if (before[key] === after[key]) return [];
    return [`${label} ${format(before[key]) ?? "-"} → ${format(after[key]) ?? "-"}`];
  });

// 날짜는 남기고, 6자리 이상 이어지는 숫자(주민번호, 계좌, 연락처 형태)는 가린다.
const DATE_OR_DIGITS =
  /(?<!\d)(20\d{2}([-.])(?:0[1-9]|1[0-2])\2(?:0[1-9]|[12]\d|3[01]))(?!\d|[-.]\d)|\d(?:[-.\s]?\d){5,}/g;

/** 직원이 직접 입력한 문장에 섞인 번호를 가린다. */
export function redactNumbers(input: string): string {
  return input.replace(DATE_OR_DIGITS, (match, date: string | undefined) =>
    date ? match : match.replace(/\d/g, "*"),
  );
}

function describeCodeChange(meta: Fields): string[] {
  const before = fields(meta.old);
  const after = fields(meta.new);
  const current = meta.op === "delete" ? before : after;
  const setting = text(current.key);
  if (setting) {
    const verb = meta.op === "insert" ? "등록" : meta.op === "delete" ? "삭제" : "수정";
    return [`${SETTING_LABELS[setting] ?? "기타 설정"} ${verb}`];
  }
  if (meta.op === "insert") return ["등록", ...pick(after, CODE_FIELDS)];
  if (meta.op === "delete") return ["삭제", ...pick(before, CODE_FIELDS)];
  if (meta.op !== "update") return [];
  const changed = changes(before, after, CODE_FIELDS);
  // 바뀌지 않은 이름은 어느 항목인지 알려 주는 용도로 남긴다.
  const name = before.name === after.name ? text(after.name) : null;
  return ["수정", ...(name ? [`대상 ${name}`] : []), ...changed];
}

/** meta 를 화면에 보여 줄 줄 단위 문구로 바꾼다. 알 수 없는 행위는 아무것도 내보내지 않는다. */
export function describeMeta(action: string, meta: Json): string[] {
  const source = fields(meta);
  switch (action) {
    case "pii.decrypt": {
      const lines: string[] = [];
      if (source.field === "rrn") lines.push("항목 주민번호");
      if (source.field === "account") lines.push("항목 계좌번호");
      if (source.reason === "payments.view") lines.push("사유 지급 정보 조회");
      if (source.reason === "payments.export") lines.push("사유 엑셀 다운로드");
      if (Array.isArray(source.worker_ids)) lines.push(`인원 ${source.worker_ids.length}명`);
      return lines;
    }
    case "excel.download":
    case "payroll.close":
      return pick(source, SUMMARY_FIELDS[action] ?? []);
    case "payroll.reopen": {
      const lines = pick(source, [["week_start", "주 시작일", text]]);
      const reason = text(source.reason);
      if (reason) lines.push(`취소 사유 ${redactNumbers(reason)}`);
      return lines;
    }
    case "payroll.edit":
      return changes(fields(source.old), fields(source.new), PAYROLL_FIELDS);
    case "user.create":
      return pick(source, [["role", "역할", role]]);
    case "user.role_change":
      return changes(
        { role: source.from },
        { role: source.to },
        [["role", "역할", role]],
      );
    case "code.change":
      return describeCodeChange(source);
    default:
      return [];
  }
}

/** code.change 의 대상 이름. 설정값은 어느 설정인지까지 쓴다. */
export function codeTargetLabel(table: string, meta: Json): string {
  const source = fields(meta);
  const key = text(fields(source.new).key) ?? text(fields(source.old).key);
  if (table === "app_settings" && key) return SETTING_LABELS[key] ?? CODE_TABLE_LABELS[table];
  return CODE_TABLE_LABELS[table] ?? table;
}
