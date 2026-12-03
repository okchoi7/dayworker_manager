import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const mocks = vi.hoisted(() => {
  const results: Record<string, { data: unknown; error: unknown }> = {};
  const calls: [string, string, unknown[]][] = [];
  // 어떤 순서로 이어 불러도 await 하면 테이블별 결과를 돌려주는 조회 빌더
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {
      then: (resolve: (value: unknown) => void) => resolve(results[table]),
    };
    for (const method of ["select", "eq", "lt", "in", "order", "limit"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push([table, method, args]);
        return builder;
      };
    }
    return builder;
  });
  const remove = vi.fn();
  const bucket = vi.fn(() => ({ remove }));
  const rpc = vi.fn();
  return { results, calls, from, remove, bucket, rpc };
});
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: mocks.from, rpc: mocks.rpc, storage: { from: mocks.bucket } }),
}));

import { purgeExpiredPending } from "./purge";

const now = new Date("2027-01-10T12:00:00.000Z");
const cutoff = "2027-01-10T10:00:00.000Z";
const ok = (data: unknown): Result => ({ data, error: null });
const failed: Result = { data: null, error: { message: "db detail" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  Object.assign(mocks.results, {
    shifts: ok([{ id: "s1" }]),
    contracts: ok([]),
    consents: ok([{ signature_path: "s1.png" }]),
  });
  mocks.remove.mockResolvedValue(ok([]));
  mocks.rpc.mockResolvedValue(ok(1));
});

describe("purgeExpiredPending", () => {
  it("2시간 지난 pending 의 서명 이미지를 지운 뒤 DB 를 폐기한다", async () => {
    expect(await purgeExpiredPending(now)).toBe(1);
    expect(mocks.calls).toContainEqual(["shifts", "eq", ["status", "pending"]]);
    expect(mocks.calls).toContainEqual(["shifts", "lt", ["created_at", cutoff]]);
    expect(mocks.bucket).toHaveBeenCalledWith("signatures");
    expect(mocks.remove).toHaveBeenCalledWith(["s1.png"]);
    expect(mocks.rpc).toHaveBeenCalledWith("purge_pending_shifts", {
      p_shift_ids: ["s1"],
      p_cutoff: cutoff,
    });
    expect(mocks.remove.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.rpc.mock.invocationCallOrder[0],
    );
  });

  it("대상이 없으면 아무것도 지우지 않는다", async () => {
    mocks.results.shifts = ok([]);
    expect(await purgeExpiredPending(now)).toBe(0);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("서명 이미지가 없으면 Storage 를 건너뛴다", async () => {
    mocks.results.consents = ok([]);
    await purgeExpiredPending(now);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalled();
  });

  it("계약서가 있는 건은 제외한다", async () => {
    mocks.results.shifts = ok([{ id: "keep-contract" }, { id: "purge" }]);
    mocks.results.contracts = ok([{ shift_id: "keep-contract" }]);
    await purgeExpiredPending(now);
    expect(mocks.calls).toContainEqual(["consents", "in", ["shift_id", ["purge"]]]);
    expect(mocks.rpc.mock.calls[0][1].p_shift_ids).toEqual(["purge"]);
  });

  it("남는 대상이 없으면 서명 이미지를 지우지 않는다", async () => {
    mocks.results.contracts = ok([{ shift_id: "s1" }]);
    expect(await purgeExpiredPending(now)).toBe(0);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("Storage 삭제 실패 시 DB 를 폐기하지 않는다", async () => {
    mocks.remove.mockResolvedValue(failed);
    await expect(purgeExpiredPending(now)).rejects.toThrow("정리하지 못했습니다.");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(["shifts", "contracts", "consents"])(
    "%s 조회 실패 시 폐기하지 않는다",
    async (table) => {
      mocks.results[table] = failed;
      await expect(purgeExpiredPending(now)).rejects.toThrow("정리하지 못했습니다.");
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it("폐기 함수 실패는 throw", async () => {
    mocks.rpc.mockResolvedValue(failed);
    await expect(purgeExpiredPending(now)).rejects.toThrow("정리하지 못했습니다.");
  });
});
