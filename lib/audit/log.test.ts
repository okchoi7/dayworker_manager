import { beforeEach, describe, expect, it, vi } from "vitest";

const insert = vi.fn();
const single = vi.fn();
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (t: string) =>
      t === "audit_logs"
        ? { insert }
        : { select: () => ({ eq: () => ({ single }) }) },
  }),
}));

import { randomBytes } from "node:crypto";
import { logAudit } from "./log";
import { encryptPii } from "@/lib/security/crypto";
import { decryptWorkerField } from "@/lib/security/decrypt";

beforeEach(() => {
  insert.mockReset();
  single.mockReset();
  process.env.PII_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.RRN_HMAC_KEY = randomBytes(32).toString("base64");
});

describe("logAudit", () => {
  it("민감 키가 meta에 있으면 거부", async () => {
    await expect(logAudit({ actorId: "a", action: "pii.decrypt", meta: { rrn: "x" } })).rejects.toThrow();
    await expect(logAudit({ actorId: "a", action: "pii.decrypt", meta: { n: { phone: "x" } } })).rejects.toThrow();
    expect(insert).not.toHaveBeenCalled();
  });
  it("정상 기록", async () => {
    insert.mockResolvedValue({ error: null });
    await logAudit({ actorId: "a", action: "payroll.close", meta: { week: "2026-11-2" } });
    expect(insert).toHaveBeenCalledOnce();
  });
});

describe("decryptWorkerField", () => {
  it("감사 로그 기록 후 복호화, 로그에 평문 없음", async () => {
    insert.mockResolvedValue({ error: null });
    single.mockResolvedValue({ data: { rrn_enc: encryptPii("9001011234567", "rrn") }, error: null });
    const out = await decryptWorkerField({ workerId: "w1", field: "rrn", actorId: "u1", reason: "excel" });
    expect(out).toBe("9001011234567");
    expect(JSON.stringify(insert.mock.calls)).not.toContain("9001011234567");
    expect(insert.mock.calls[0][0]).toMatchObject({ action: "pii.decrypt", target_id: "w1" });
  });
  it("로그 실패 시 복호화하지 않음(fail-closed)", async () => {
    insert.mockResolvedValue({ error: { message: "x" } });
    await expect(decryptWorkerField({ workerId: "w1", field: "rrn", actorId: "u1", reason: "r" })).rejects.toThrow();
    expect(single).not.toHaveBeenCalled();
  });
});
