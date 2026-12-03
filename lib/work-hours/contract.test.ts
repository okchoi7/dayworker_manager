import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hashContractBody } from "@/lib/submission/contract-body";
import type { Database } from "@/lib/types/database";

const mocks = vi.hoisted(() => ({ logAudit: vi.fn() }));
vi.mock("@/lib/audit/log", () => ({ logAudit: mocks.logAudit }));

import { viewSignedContract } from "./contract";

const SHIFT = "00000000-0000-4000-8000-000000000001";
const BODY = "근로계약서 본문";
const contract = {
  id: "contract-id",
  body_snapshot: BODY,
  body_hash: hashContractBody(BODY),
  signature_path: "contract/e/s.png",
  signed_at: "2026-12-03T06:00:00+00:00",
};

function fakeClient({
  read = { data: contract as unknown, error: null as unknown },
  sign = { data: { signedUrl: "https://signed" } as unknown, error: null as unknown },
} = {}) {
  const eq = vi.fn(() => ({ maybeSingle: async () => read }));
  const createSignedUrl = vi.fn(async () => sign);
  const client = {
    from: () => ({ select: () => ({ eq }) }),
    storage: { from: () => ({ createSignedUrl }) },
  };
  return { client: client as unknown as SupabaseClient<Database>, eq, createSignedUrl };
}

const view = (client: SupabaseClient<Database>) =>
  viewSignedContract(client, { shiftId: SHIFT, actorId: "actor" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.logAudit.mockResolvedValue(undefined);
});

describe("viewSignedContract", () => {
  it("감사 로그를 남긴 뒤 60초짜리 서명 주소를 발급한다", async () => {
    const { client, eq, createSignedUrl } = fakeClient();
    expect(await view(client)).toEqual({
      ok: true,
      data: { body: BODY, signedAt: contract.signed_at, signatureUrl: "https://signed" },
    });
    expect(eq).toHaveBeenCalledWith("shift_id", SHIFT);
    expect(mocks.logAudit).toHaveBeenCalledWith({
      actorId: "actor",
      action: "contract.view",
      targetTable: "contracts",
      targetId: "contract-id",
      meta: { shiftId: SHIFT },
    });
    expect(createSignedUrl).toHaveBeenCalledWith(contract.signature_path, 60);
    expect(mocks.logAudit.mock.invocationCallOrder[0]).toBeLessThan(
      createSignedUrl.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ["계약 없음", { data: null, error: null }, "NOT_FOUND"],
    ["조회 실패", { data: null, error: { message: "x" } }, "INTERNAL"],
    ["해시 불일치", { data: { ...contract, body_snapshot: "바뀐 본문" }, error: null }, "INTERNAL"],
  ])("%s이면 기록과 주소 발급 없이 %s", async (_, read, code) => {
    const { client, createSignedUrl } = fakeClient({ read });
    const result = await view(client);
    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(JSON.stringify(result)).not.toContain("본문");
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("감사 로그 기록에 실패하면 본문과 주소를 내보내지 않는다", async () => {
    mocks.logAudit.mockRejectedValue(new Error("x"));
    const { client, createSignedUrl } = fakeClient();
    const result = await view(client);
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).not.toContain(BODY);
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("서명 주소를 발급하지 못하면 본문도 내보내지 않는다", async () => {
    const { client } = fakeClient({ sign: { data: null, error: { message: "x" } } });
    const result = await view(client);
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).not.toContain(BODY);
  });
});
