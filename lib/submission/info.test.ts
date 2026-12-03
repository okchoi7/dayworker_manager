import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), remove: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ rpc: mocks.rpc, storage: { from: mocks.from } }),
}));

import { decryptPiiUnsafe } from "@/lib/security/crypto";
import { hashRrn } from "@/lib/security/hash";

import { saveWorkerInfo } from "./info";

const input = {
  name: "홍길동",
  phone: "010-1234-5678",
  rrn: "900101-1234568",
  plannedStart: "22:00",
  plannedEnd: "06:00",
  bankId: "bank-1",
  accountNumber: "012345678901",
};
const params = { eventId: "event-1", workDate: "2026-12-03", input };

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PII_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  process.env.RRN_HMAC_KEY = randomBytes(32).toString("base64");
  mocks.rpc.mockResolvedValue({ data: { shift_id: "shift-1", signature_paths: [] }, error: null });
  mocks.from.mockReturnValue({ remove: mocks.remove });
  mocks.remove.mockResolvedValue({ error: null });
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

describe("saveWorkerInfo", () => {
  it("암호문과 해시만 보내고 평문 주민번호/계좌번호는 보내지 않는다", async () => {
    expect(await saveWorkerInfo(params)).toEqual({ ok: true, data: { shiftId: "shift-1" } });

    const [name, args] = mocks.rpc.mock.calls[0];
    expect(name).toBe("submit_worker_info");
    const sent = JSON.stringify(args);
    for (const raw of ["900101-1234568", "9001011234568", "012345678901"]) {
      expect(sent).not.toContain(raw);
    }
    expect(args).toMatchObject({
      p_event_id: "event-1",
      p_work_date: "2026-12-03",
      p_planned_start: "2026-12-03T22:00:00+09:00",
      p_planned_end: "2026-12-04T06:00:00+09:00",
      p_prev_shift_id: null,
      p_rrn_hash: hashRrn(input.rrn),
      p_name: "홍길동",
      p_phone: "010-1234-5678",
      p_bank_id: "bank-1",
    });
    expect(decryptPiiUnsafe(args.p_rrn_enc, "rrn")).toBe("9001011234568");
    expect(decryptPiiUnsafe(args.p_account_enc, "account")).toBe("012345678901");
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("교체한 건의 서명 파일을 지우고, 삭제에 실패해도 성공으로 본다", async () => {
    mocks.rpc.mockResolvedValue({
      data: { shift_id: "shift-2", signature_paths: ["a/sign.png"] },
      error: null,
    });
    mocks.remove.mockResolvedValue({ error: { message: "storage" } });

    expect(await saveWorkerInfo({ ...params, prevShiftId: "shift-1" })).toMatchObject({ ok: true });
    expect(mocks.rpc.mock.calls[0][1].p_prev_shift_id).toBe("shift-1");
    expect(mocks.from).toHaveBeenCalledWith("signatures");
    expect(mocks.remove).toHaveBeenCalledWith(["a/sign.png"]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("a/sign.png");
  });

  it.each([
    ["EVENT_NOT_OPEN", "INVALID_STATE"],
    ["EVENT_DATE_MISMATCH", "INVALID_STATE"],
    ["ALREADY_SUBMITTED", "CONFLICT"],
    ["WORKER_NAME_MISMATCH", "CONFLICT"],
    ["BANK_UNAVAILABLE", "VALIDATION"],
    ["INVALID_PLANNED_TIME", "VALIDATION"],
    ["something else", "INTERNAL"],
  ])("DB 오류 %s -> %s", async (message, code) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message, code: "P0001" } });
    expect(await saveWorkerInfo(params)).toMatchObject({ ok: false, error: { code } });
  });

  it("알 수 없는 DB 오류의 메시지는 응답과 로그에 남기지 않는다", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "Key (phone)=(010-1234-5678) exists", code: "23505" },
    });
    const result = await saveWorkerInfo(params);
    expect(JSON.stringify([result, log.mock.calls])).not.toContain("010-1234-5678");
  });
});
