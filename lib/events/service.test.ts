import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { canTransitionEvent, EVENT_STATUSES } from "@/lib/domain/status";
import type { Database } from "@/lib/types/database";
import { changeEventStatus, createEvent, reissueQrToken, updateEvent } from "./service";
import { generateQrToken } from "./token";

const ID = "00000000-0000-4000-8000-000000000000";
const input = {
  name: "송년 연회",
  eventDate: "2027-01-10",
  workPlace: "호텔식음료팀 연회장",
  workTask: "홀서빙",
  expectedHeadcount: null,
};

/** insert().select().single() 과 update().eq()[.eq()].select() 체인을 흉내 낸다. */
function fakeClient(result: { data?: unknown; error: unknown }) {
  const single = vi.fn().mockResolvedValue(result);
  const insert = vi.fn(() => ({ select: () => ({ single }) }));
  const select = vi.fn().mockResolvedValue(result);
  const filter = { eq: vi.fn(), select };
  filter.eq.mockReturnValue(filter);
  const update = vi.fn(() => filter);
  const from = vi.fn(() => ({ insert, update }));
  return {
    client: { from } as unknown as SupabaseClient<Database>,
    from,
    insert,
    update,
    eq: filter.eq,
  };
}

describe("generateQrToken", () => {
  it("DB 제약과 같은 43자 base64url이고 매번 다르다", () => {
    const tokens = Array.from({ length: 100 }, generateQrToken);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set(tokens).size).toBe(tokens.length);
  });
});

describe("createEvent", () => {
  it("draft 상태와 새 토큰으로 저장하고 id를 돌려준다", async () => {
    const { client, from, insert } = fakeClient({ data: { id: ID }, error: null });
    expect(await createEvent(client, input)).toEqual({ ok: true, data: { id: ID } });
    expect(from).toHaveBeenCalledWith("events");
    expect(insert).toHaveBeenCalledWith({
      name: "송년 연회",
      event_date: "2027-01-10",
      work_place: "호텔식음료팀 연회장",
      work_task: "홀서빙",
      expected_headcount: null,
      status: "draft",
      qr_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      created_by: null,
    });
  });
});

describe("updateEvent", () => {
  const request = { ...input, id: ID, updatedAt: "2026-12-03T02:11:29.123456+00:00" };

  it("상태와 토큰은 바꾸지 않는다", async () => {
    const { client, update, eq } = fakeClient({ data: [{ id: ID }], error: null });
    expect(await updateEvent(client, request)).toMatchObject({ ok: true });
    expect(update).toHaveBeenCalledWith({
      name: "송년 연회",
      event_date: "2027-01-10",
      work_place: "호텔식음료팀 연회장",
      work_task: "홀서빙",
      expected_headcount: null,
    });
    expect(eq).toHaveBeenCalledWith("id", ID);
  });

  it("화면에서 본 updated_at을 조건으로 저장한다", async () => {
    const { client, eq } = fakeClient({ data: [{ id: ID }], error: null });
    await updateEvent(client, request);
    expect(eq).toHaveBeenCalledWith("updated_at", request.updatedAt);
  });

  it("그 사이 행사가 바뀌었으면 CONFLICT", async () => {
    const { client } = fakeClient({ data: [], error: null });
    expect(await updateEvent(client, request)).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
  });
});

const pairs = EVENT_STATUSES.flatMap((from) => EVENT_STATUSES.map((to) => ({ from, to })));
const allowed = ["draft>open", "open>closed", "closed>open"];

describe("changeEventStatus", () => {
  it("허용 전환은 draft>open, open>closed, closed>open 뿐이다", () => {
    expect(pairs.filter((p) => canTransitionEvent(p.from, p.to)).map((p) => `${p.from}>${p.to}`).sort())
      .toEqual([...allowed].sort());
  });

  it.each(pairs.filter((p) => allowed.includes(`${p.from}>${p.to}`)))(
    "$from -> $to 는 현재 상태를 조건으로 저장한다",
    async ({ from, to }) => {
      const { client, update, eq } = fakeClient({ data: [{ id: ID }], error: null });
      expect(await changeEventStatus(client, { id: ID, from, to })).toMatchObject({ ok: true });
      expect(update).toHaveBeenCalledWith({ status: to });
      expect(eq).toHaveBeenCalledWith("id", ID);
      expect(eq).toHaveBeenCalledWith("status", from);
    },
  );

  it.each(pairs.filter((p) => !allowed.includes(`${p.from}>${p.to}`)))(
    "$from -> $to 는 DB에 접근하지 않고 거부한다",
    async ({ from, to }) => {
      const { client, from: table } = fakeClient({ data: [], error: null });
      expect(await changeEventStatus(client, { id: ID, from, to })).toMatchObject({
        ok: false,
        error: { code: "INVALID_STATE" },
      });
      expect(table).not.toHaveBeenCalled();
    },
  );

  it("그 사이 상태가 바뀌었으면 CONFLICT", async () => {
    const { client } = fakeClient({ data: [], error: null });
    expect(await changeEventStatus(client, { id: ID, from: "draft", to: "open" })).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
  });
});

describe("reissueQrToken", () => {
  const request = { id: ID, updatedAt: "2026-12-03T02:11:29.123456+00:00" };

  it("화면에서 본 updated_at을 조건으로 새 토큰만 저장한다", async () => {
    const { client, update, eq } = fakeClient({ data: [{ id: ID }], error: null });
    expect(await reissueQrToken(client, request)).toMatchObject({ ok: true });
    expect(update).toHaveBeenCalledWith({
      qr_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    expect(eq).toHaveBeenCalledWith("id", ID);
    expect(eq).toHaveBeenCalledWith("updated_at", request.updatedAt);
  });

  it("그 사이 행사가 바뀌었으면 CONFLICT", async () => {
    const { client } = fakeClient({ data: [], error: null });
    expect(await reissueQrToken(client, request)).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
  });

  it("DB 오류 문구를 노출하지 않는다", async () => {
    const result = await reissueQrToken(
      fakeClient({ error: { message: "db detail", code: "XX000" } }).client,
      request,
    );
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).not.toContain("db detail");
  });
});

describe("DB 오류 변환", () => {
  it.each([
    [{ message: "EVENT_INVALID_TRANSITION" }, "INVALID_STATE"],
    [{ message: "EVENT_HAS_SUBMISSIONS" }, "LOCKED"],
    [{ message: "rls", code: "42501" }, "FORBIDDEN"],
    [{ message: "db detail", code: "XX000" }, "INTERNAL"],
  ])("%j -> %s", async (error, code) => {
    const results = [
      await createEvent(fakeClient({ error }).client, input),
      await updateEvent(fakeClient({ error }).client, {
        ...input,
        id: ID,
        updatedAt: "2026-12-03T02:11:29.123456+00:00",
      }),
      await changeEventStatus(fakeClient({ error }).client, { id: ID, from: "draft", to: "open" }),
    ];
    for (const result of results) {
      expect(result).toMatchObject({ ok: false, error: { code } });
      expect(JSON.stringify(result)).not.toContain(error.message);
    }
  });
});
