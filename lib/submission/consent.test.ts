import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  bucket: vi.fn(),
  template: vi.fn(),
  consent: vi.fn(),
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
        maybeSingle: table === "consent_templates" ? mocks.template : mocks.consent,
      };
      return query;
    },
  }),
}));

import { saveConsent } from "./consent";

const image = Buffer.alloc(32);
image.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
image.write("IHDR", 12, "latin1");
image.writeUInt32BE(600, 16);
image.writeUInt32BE(200, 20);

const input = {
  templateId: "template-1",
  itemResults: { ga: true },
  signature: `data:image/png;base64,${image.toString("base64")}`,
};
const params = {
  eventId: "event-1",
  shiftId: "shift-1",
  input,
  ip: "203.0.113.5",
  userAgent: "ua".repeat(400),
};
const template = {
  id: "template-1",
  version: 1,
  body: "b",
  items: [{ key: "ga", label: "가", required: true, text: "t" }],
};

let log: ReturnType<typeof vi.spyOn>;
const uploadedPath = () => mocks.upload.mock.calls[0][0] as string;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.template.mockResolvedValue({ data: template, error: null });
  mocks.consent.mockResolvedValue({ data: null, error: null });
  mocks.bucket.mockReturnValue({ upload: mocks.upload, remove: mocks.remove });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ data: "created", error: null });
  log?.mockRestore();
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveConsent", () => {
  it("서명을 올리고 그 경로와 함께 이력을 남긴다", async () => {
    expect(await saveConsent(params)).toEqual({ ok: true, data: undefined });
    expect(mocks.bucket).toHaveBeenCalledWith("signatures");
    expect(uploadedPath()).toMatch(/^consent\/event-1\/[0-9a-f-]{36}\.png$/);
    expect(mocks.upload.mock.calls[0][1]).toEqual(image);
    expect(mocks.upload.mock.calls[0][2]).toEqual({ contentType: "image/png" });
    expect(mocks.rpc).toHaveBeenCalledWith("record_consent", {
      p_shift_id: "shift-1",
      p_event_id: "event-1",
      p_template_id: "template-1",
      p_item_results: { ga: true },
      p_ip: "203.0.113.5",
      p_user_agent: "ua".repeat(250),
      p_signature_path: uploadedPath(),
    });
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("알 수 없는 IP 와 빈 user agent 는 null 로 남긴다", async () => {
    await saveConsent({ ...params, ip: "unknown", userAgent: "" });
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_ip: null, p_user_agent: null });
  });

  it.each([
    ["다른 동의서", { templateId: "old" }, "CONFLICT"],
    ["필수 미동의", { itemResults: { ga: false } }, "VALIDATION"],
    ["PNG 아님", { signature: "data:image/png;base64,AAAA" }, "VALIDATION"],
  ])("%s 이면 올리지도 저장하지도 않는다", async (_, change, code) => {
    const result = await saveConsent({ ...params, input: { ...input, ...change } });
    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("활성 동의서가 없거나 조회에 실패하면 throw", async () => {
    mocks.template.mockResolvedValue({ data: null, error: null });
    await expect(saveConsent(params)).rejects.toThrow();
    mocks.template.mockResolvedValue({ data: null, error: { message: "db" } });
    await expect(saveConsent(params)).rejects.toThrow();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("업로드에 실패하면 이력을 남기지 않는다", async () => {
    mocks.upload.mockResolvedValue({ error: { message: "storage" } });
    expect(await saveConsent(params)).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("이미 동의한 건이면 새 파일을 지우고 성공으로 본다", async () => {
    mocks.rpc.mockResolvedValue({ data: "exists", error: null });
    expect(await saveConsent(params)).toMatchObject({ ok: true });
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath()]);
  });

  it.each([
    ["EVENT_NOT_OPEN", "INVALID_STATE"],
    ["SHIFT_NOT_FOUND", "INVALID_STATE"],
    ["TEMPLATE_CHANGED", "CONFLICT"],
  ])("DB 거부 %s -> %s, 파일 삭제", async (message, code) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message, code: "P0001" } });
    expect(await saveConsent(params)).toMatchObject({ ok: false, error: { code } });
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath()]);
  });

  it("알 수 없는 오류는 기록이 없을 때 파일을 지우고, 상세를 남기지 않는다", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "detail 203.0.113.5", code: "XX000" },
    });
    const result = await saveConsent(params);
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(mocks.remove).toHaveBeenCalledWith([uploadedPath()]);
    expect(JSON.stringify([result, log.mock.calls])).not.toContain("203.0.113.5");
  });

  it.each([
    ["기록이 있음", { data: { id: "c" }, error: null }],
    ["확인 실패", { data: null, error: { message: "db" } }],
  ])("알 수 없는 오류에서 %s 이면 파일을 남긴다", async (_, lookup) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "fetch failed", code: "" } });
    mocks.consent.mockResolvedValue(lookup);
    expect(await saveConsent(params)).toMatchObject({ ok: false });
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
