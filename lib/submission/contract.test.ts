import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  bucket: vi.fn(),
  download: vi.fn(),
  /** 테이블 이름별 maybeSingle 결과 */
  row: vi.fn(),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: mocks.rpc,
    storage: { from: mocks.bucket },
    from: (table: string) => {
      const query = {
        select: () => query,
        lte: () => query,
        order: () => query,
        limit: () => query,
        eq: () => query,
        maybeSingle: () => Promise.resolve(mocks.row(table)),
      };
      return query;
    },
  }),
}));

import { buildContractDraft, readSignedContract, saveContract } from "./contract";
import { hashContractBody } from "./contract-body";

const image = Buffer.alloc(32);
image.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
image.write("IHDR", 12, "latin1");
image.writeUInt32BE(600, 16);
image.writeUInt32BE(200, 20);

const body = "회사 홍길동 10,900 연회장 홀서빙 09:00~17:00";
const tables = {
  events: { work_place: "연회장", work_task: "홀서빙" },
  shifts: {
    work_date: "2026-12-03",
    planned_start: "2026-12-03T00:00:00+00:00",
    planned_end: "2026-12-03T08:00:00+00:00",
  },
  shift_worker_drafts: { name: "홍길동" },
  contract_templates: {
    id: "template-1",
    body: "{{employer_name}} {{worker_name}} {{hourly_wage}} {{work_place}} {{work_task}} {{start_time}}~{{end_time}}",
  },
  app_settings: { value: { name: "회사", representative: "대표", address: "주소" } },
  wage_rates: { hourly_wage: 10900 },
  contracts: null,
};
type Table = keyof typeof tables;

let rows: Record<Table, unknown>;
let failing: Table | null;

const params = {
  eventId: "event-1",
  shiftId: "shift-1",
  input: {
    templateId: "template-1",
    bodyHash: hashContractBody(body),
    signature: `data:image/png;base64,${image.toString("base64")}`,
  },
};

let log: ReturnType<typeof vi.spyOn>;
const uploadedPath = () => mocks.upload.mock.calls[0][0] as string;

beforeEach(() => {
  vi.clearAllMocks();
  rows = { ...tables };
  failing = null;
  mocks.row.mockImplementation((table: Table) =>
    table === failing
      ? { data: null, error: { message: "db" } }
      : { data: rows[table], error: null },
  );
  mocks.bucket.mockReturnValue({ upload: mocks.upload, remove: mocks.remove });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ data: "created", error: null });
  log?.mockRestore();
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("buildContractDraft", () => {
  it("DB 값으로 본문과 해시를 만든다", async () => {
    expect(await buildContractDraft(params)).toEqual({
      templateId: "template-1",
      body,
      bodyHash: hashContractBody(body),
      workPlace: "연회장",
      workTask: "홀서빙",
    });
  });

  it.each(["shifts", "shift_worker_drafts"] as const)("%s 행이 없으면 null", async (table) => {
    rows[table] = null;
    expect(await buildContractDraft(params)).toBeNull();
  });

  it.each(["events", "contract_templates", "app_settings", "wage_rates"] as const)(
    "%s 값이 없으면 기본값 없이 throw",
    async (table) => {
      rows[table] = null;
      await expect(buildContractDraft(params)).rejects.toThrow();
    },
  );

  it.each(["shifts", "shift_worker_drafts", "wage_rates"] as const)(
    "%s 조회에 실패하면 throw",
    async (table) => {
      failing = table;
      await expect(buildContractDraft(params)).rejects.toThrow();
    },
  );
});

describe("saveContract", () => {
  it("서명을 올리고 서버가 만든 본문을 저장한다", async () => {
    expect(await saveContract(params)).toEqual({ ok: true, data: undefined });
    expect(mocks.bucket).toHaveBeenCalledWith("signatures");
    expect(uploadedPath()).toMatch(/^contract\/event-1\/[0-9a-f-]{36}\.png$/);
    expect(mocks.upload.mock.calls[0][1]).toEqual(image);
    expect(mocks.rpc).toHaveBeenCalledWith("sign_contract", {
      p_shift_id: "shift-1",
      p_event_id: "event-1",
      p_template_id: "template-1",
      p_work_place: "연회장",
      p_work_task: "홀서빙",
      p_body: body,
      p_body_hash: hashContractBody(body),
      p_signature_path: uploadedPath(),
    });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it.each([
    ["다른 양식", { templateId: "old" }, "CONFLICT"],
    ["다른 본문 해시", { bodyHash: "0".repeat(64) }, "CONFLICT"],
    ["PNG 아님", { signature: "data:image/png;base64,AAAA" }, "VALIDATION"],
  ])("%s 이면 올리지도 저장하지도 않는다", async (_, change, code) => {
    const result = await saveContract({ ...params, input: { ...params.input, ...change } });
    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("화면을 연 뒤 시급이 바뀌면 거부한다", async () => {
    rows.wage_rates = { hourly_wage: 11000 };
    expect(await saveContract(params)).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it.each([
    ["이미 서명한 건은 성공", { id: "c" }, true],
    ["교체되거나 폐기된 건은 실패", null, false],
  ])("임시 입력값이 없을 때 %s", async (_, contract, success) => {
    rows.shift_worker_drafts = null;
    rows.contracts = contract;
    expect((await saveContract(params)).ok).toBe(success);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("업로드에 실패하면 저장하지 않는다", async () => {
    mocks.upload.mockResolvedValue({ error: { message: "storage" } });
    expect(await saveContract(params)).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("DB 가 exists 를 돌려주면 새 파일을 지우고 성공으로 본다", async () => {
    mocks.rpc.mockResolvedValue({ data: "exists", error: null });
    expect(await saveContract(params)).toMatchObject({ ok: true });
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath()]);
  });

  it.each([
    ["EVENT_NOT_OPEN", "INVALID_STATE"],
    ["EVENT_DATE_MISMATCH", "INVALID_STATE"],
    ["PAYROLL_WEEK_CLOSED", "INVALID_STATE"],
    ["SHIFT_NOT_FOUND", "INVALID_STATE"],
    ["CONSENT_REQUIRED", "INVALID_STATE"],
    ["CONTRACT_CHANGED", "CONFLICT"],
    ["TEMPLATE_CHANGED", "CONFLICT"],
    ["WORKER_NAME_MISMATCH", "CONFLICT"],
  ])("DB 거부 %s -> %s, 파일 삭제", async (message, code) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message, code: "P0001" } });
    expect(await saveContract(params)).toMatchObject({ ok: false, error: { code } });
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath()]);
  });

  it("알 수 없는 오류는 기록이 없을 때 파일을 지우고, 상세를 남기지 않는다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "홍길동 detail", code: "XX000" } });
    const result = await saveContract(params);
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath()]);
    expect(JSON.stringify([result, log.mock.calls])).not.toContain("홍길동");
  });

  it("알 수 없는 오류라도 계약 기록이 있으면 파일을 남긴다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "fetch failed", code: "" } });
    rows.contracts = { id: "c" };
    expect(await saveContract(params)).toMatchObject({ ok: false });
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe("readSignedContract", () => {
  const signed = {
    body_snapshot: body,
    body_hash: hashContractBody(body),
    signature_path: "contract/event-1/a.png",
    signed_at: "2026-12-03T00:10:00+00:00",
  };

  beforeEach(() => {
    rows.contracts = signed;
    mocks.bucket.mockReturnValue({ download: mocks.download });
    mocks.download.mockResolvedValue({ data: new Blob([new Uint8Array(image)]), error: null });
  });

  it("저장한 본문과 서명 이미지를 data URL 로 돌려준다", async () => {
    expect(await readSignedContract(params)).toEqual({
      body,
      signedAt: signed.signed_at,
      signatureDataUrl: params.input.signature,
    });
    expect(mocks.bucket).toHaveBeenCalledWith("signatures");
    expect(mocks.download).toHaveBeenCalledWith(signed.signature_path);
  });

  it.each(["shifts", "contracts"] as const)(
    "%s 행이 없으면(다른 행사, 미서명) 파일을 읽지 않고 null",
    async (table) => {
      rows[table] = null;
      expect(await readSignedContract(params)).toBeNull();
      expect(mocks.download).not.toHaveBeenCalled();
    },
  );

  it.each(["shifts", "contracts"] as const)("%s 조회에 실패하면 throw", async (table) => {
    failing = table;
    await expect(readSignedContract(params)).rejects.toThrow("조회하지 못했습니다.");
  });

  it("본문이 해시와 다르면 보여 주지 않는다", async () => {
    rows.contracts = { ...signed, body_snapshot: `${body} 변조` };
    await expect(readSignedContract(params)).rejects.toThrow("해시");
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it("서명 파일을 읽지 못하면 throw", async () => {
    mocks.download.mockResolvedValue({ data: null, error: { message: "storage" } });
    await expect(readSignedContract(params)).rejects.toThrow("조회하지 못했습니다.");
  });
});
