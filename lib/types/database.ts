// PRD 9장 기반 수기 타입. Task 003 이후 `generate_typescript_types` 결과로 교체 가능하도록
// 테이블 이름과 Row/Insert/Update 구조를 Supabase 생성 타입과 같은 형태로 둔다.
// `*_enc` 컬럼은 암호화된 문자열이다. 평문 주민번호/계좌번호는 어떤 타입에도 두지 않는다.

import type { Role } from "@/lib/domain/roles";
import type {
  EventStatus,
  MessageStatus,
  PayrollWeekStatus,
  ShiftStatus,
} from "@/lib/domain/status";

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

type Base = { id: string; created_at: string; updated_at: string };
type Timestamps = "id" | "created_at" | "updated_at";

/** Row에서 Insert/Update 타입을 유도한다. 기본 컬럼은 선택값. */
type InsertOf<R extends Base> = Omit<R, Timestamps> & Partial<Pick<R, Timestamps>>;
type UpdateOf<R extends Base> = Partial<R>;

type Table<R extends Base> = { Row: R; Insert: InsertOf<R>; Update: UpdateOf<R>; Relationships: [] };

/** consents.item_results: 항목 키(가, 나, 다, 라 등) → 동의 여부 */
export type ConsentItemResults = Record<string, boolean>;
/** consent_templates.items */
export type ConsentTemplateItem = { key: string; label: string; required: boolean; text: string };

export type ProfileRow = Base & { user_id: string; name: string; role: Role; is_active: boolean };
export type WageRateRow = Base & { effective_from: string; hourly_wage: number; created_by: string | null };
export type InsuranceRateRow = Base & { effective_from: string; rate: number; created_by: string | null };
export type BankRow = Base & { code: string; name: string; is_active: boolean };
export type PublicHolidayRow = Base & { holiday_date: string; name: string };
export type AppSettingRow = Base & { key: string; value: Json };

export type EventRow = Base & {
  name: string;
  event_date: string;
  work_place: string;
  work_task: string;
  expected_headcount: number | null;
  qr_token: string;
  status: EventStatus;
  created_by: string | null;
};

export type WorkerRow = Base & {
  name: string;
  phone: string;
  rrn_enc: string;
  rrn_hash: string;
  bank_id: string | null;
  account_enc: string;
  account_holder: string;
};

export type ConsentTemplateRow = Base & {
  version: number;
  body: string;
  items: ConsentTemplateItem[];
  effective_from: string;
};
export type ConsentRow = Base & {
  shift_id: string;
  template_id: string;
  item_results: ConsentItemResults;
  agreed_at: string;
  ip: string | null;
  user_agent: string | null;
  signature_path: string;
};
export type ContractTemplateRow = Base & { version: number; body: string; effective_from: string };
export type ContractRow = Base & {
  shift_id: string;
  template_id: string;
  body_snapshot: string;
  body_hash: string;
  signature_path: string;
  signed_at: string;
  pdf_path: string | null;
};

export type ShiftRow = Base & {
  event_id: string;
  worker_id: string;
  work_date: string;
  planned_start: string;
  planned_end: string;
  actual_start: string | null;
  actual_end: string | null;
  break_minutes: number | null;
  status: ShiftStatus;
  hours_entered_by: string | null;
};

export type PayrollWeekRow = Base & {
  week_start: string;
  week_end: string;
  status: PayrollWeekStatus;
  closed_by: string | null;
  closed_at: string | null;
  reopened_by: string | null;
  reopen_reason: string | null;
};
export type PayrollItemRow = Base & {
  payroll_week_id: string;
  worker_id: string;
  day_hours: number;
  night_hours: number;
  overtime_hours: number;
  holiday_hours: number;
  base_pay: number;
  weekly_holiday_pay: number;
  night_pay: number;
  overtime_pay: number;
  holiday_pay: number;
  gross_pay: number;
  employment_insurance: number;
  deduction: number;
  net_pay: number;
  applied_wage: number;
  applied_ins_rate: number;
  is_manually_edited: boolean;
};

export type AuditLogRow = Base & {
  actor_id: string | null;
  action: string;
  target_table: string | null;
  target_id: string | null;
  meta: Json;
};
export type MessageLogRow = Base & {
  payroll_item_id: string;
  channel: string;
  status: MessageStatus;
  sent_at: string | null;
  error: string | null;
};

/** 제출 횟수 제한 카운터. 서버(service role) 전용이며 Base 컬럼이 없다. */
export type SubmitRateLimitRow = { key: string; window_start: string; hits: number };

/** 서명 전 근로자 입력값. 서버(service role) 전용이며 키는 shift_id 다. */
export type ShiftWorkerDraftRow = {
  shift_id: string;
  created_at: string;
  name: string;
  phone: string;
  bank_id: string;
  account_enc: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow>;
      wage_rates: Table<WageRateRow>;
      insurance_rates: Table<InsuranceRateRow>;
      banks: Table<BankRow>;
      public_holidays: Table<PublicHolidayRow>;
      app_settings: Table<AppSettingRow>;
      events: Table<EventRow>;
      workers: Omit<Table<WorkerRow>, "Relationships"> & {
        Relationships: [
          {
            foreignKeyName: "workers_bank_id_fkey";
            columns: ["bank_id"];
            isOneToOne: false;
            referencedRelation: "banks";
            referencedColumns: ["id"];
          },
        ];
      };
      consent_templates: Table<ConsentTemplateRow>;
      consents: Table<ConsentRow>;
      contract_templates: Table<ContractTemplateRow>;
      contracts: Table<ContractRow>;
      shifts: Omit<Table<ShiftRow>, "Relationships"> & {
        Relationships: [
          {
            foreignKeyName: "shifts_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shifts_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      payroll_weeks: Table<PayrollWeekRow>;
      payroll_items: Omit<Table<PayrollItemRow>, "Relationships"> & {
        Relationships: [
          {
            foreignKeyName: "payroll_items_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: Table<AuditLogRow>;
      message_logs: Omit<Table<MessageLogRow>, "Relationships"> & {
        Relationships: [
          {
            foreignKeyName: "message_logs_payroll_item_id_fkey";
            columns: ["payroll_item_id"];
            isOneToOne: false;
            referencedRelation: "payroll_items";
            referencedColumns: ["id"];
          },
        ];
      };
      submit_rate_limits: {
        Row: SubmitRateLimitRow;
        Insert: Omit<SubmitRateLimitRow, "hits"> & { hits?: number };
        Update: Partial<SubmitRateLimitRow>;
        Relationships: [];
      };
      shift_worker_drafts: {
        Row: ShiftWorkerDraftRow;
        Insert: Omit<ShiftWorkerDraftRow, "created_at"> & { created_at?: string };
        Update: Partial<ShiftWorkerDraftRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      admin_create_profile: {
        Args: { p_actor: string; p_user_id: string; p_name: string; p_role: Role };
        Returns: undefined;
      };
      admin_update_user: {
        Args: { p_actor: string; p_user_id: string; p_name: string; p_role: Role; p_is_active: boolean };
        Returns: undefined;
      };
      closed_week_ranges: {
        Args: { p_from: string; p_to: string };
        Returns: { week_start: string; week_end: string }[];
      };
      save_shift_hours: {
        Args: {
          p_rows: {
            shift_id: string;
            updated_at: string;
            actual_start: string;
            actual_end: string;
            break_minutes: number;
          }[];
        };
        Returns: number;
      };
      close_payroll_week: {
        Args: {
          p_week_start: string;
          p_shifts: { shift_id: string; updated_at: string }[];
          p_items: { item_id: string; updated_at: string }[];
        };
        Returns: { week_id: string; headcount: number };
      };
      reopen_payroll_week: {
        Args: { p_week_id: string; p_closed_at: string; p_reason: string };
        Returns: { reverted: number };
      };
      save_payroll_calculation: {
        Args: {
          p_week_start: string;
          p_shifts: { shift_id: string; updated_at: string }[];
          p_items: {
            worker_id: string;
            day_hours: number;
            night_hours: number;
            overtime_hours: number;
            holiday_hours: number;
            base_pay: number;
            weekly_holiday_pay: number;
            night_pay: number;
            overtime_pay: number;
            holiday_pay: number;
            gross_pay: number;
            employment_insurance: number;
            applied_wage: number;
            applied_ins_rate: number;
          }[];
          /** 없으면 수기 수정 건이 있을 때 PAYROLL_MANUAL_ITEMS */
          p_manual_mode?: "keep" | "overwrite" | null;
        };
        Returns: { saved: number; kept: number };
      };
      hit_submit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      purge_pending_shifts: {
        Args: { p_shift_ids: string[]; p_cutoff: string };
        Returns: number;
      };
      record_consent: {
        Args: {
          p_shift_id: string;
          p_event_id: string;
          p_template_id: string;
          p_item_results: ConsentItemResults;
          p_ip: string | null;
          p_user_agent: string | null;
          p_signature_path: string;
        };
        Returns: "created" | "exists";
      };
      sign_contract: {
        Args: {
          p_shift_id: string;
          p_event_id: string;
          p_template_id: string;
          p_work_place: string;
          p_work_task: string;
          p_body: string;
          p_body_hash: string;
          p_signature_path: string;
        };
        Returns: "created" | "exists";
      };
      submit_worker_info: {
        Args: {
          p_event_id: string;
          p_work_date: string;
          p_planned_start: string;
          p_planned_end: string;
          p_prev_shift_id: string | null;
          p_rrn_hash: string;
          p_rrn_enc: string;
          p_name: string;
          p_phone: string;
          p_bank_id: string;
          p_account_enc: string;
        };
        Returns: { shift_id: string; signature_paths: string[] };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type TableName = keyof Database["public"]["Tables"];
export type Row<T extends TableName> = Database["public"]["Tables"][T]["Row"];
export type Insert<T extends TableName> = Database["public"]["Tables"][T]["Insert"];
export type Update<T extends TableName> = Database["public"]["Tables"][T]["Update"];
