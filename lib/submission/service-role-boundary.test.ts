import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// service role 은 RLS 를 우회한다. 사용처가 늘어나면 이 목록을 의식적으로 고치게 한다.
const ALLOWED = [
  "app/(staff)/admin/users/actions.ts",
  "app/(staff)/admin/users/page.tsx",
  "lib/audit/log.ts",
  "lib/events/public.ts",
  "lib/security/decrypt.ts",
  "lib/submission/banks.ts",
  "lib/submission/consent.ts",
  "lib/submission/contract.ts",
  "lib/submission/info.ts",
  "lib/submission/purge.ts",
  "lib/submission/rate-limit.ts",
  "lib/submission/session.ts",
];

const root = path.resolve(import.meta.dirname, "../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
    .map((file) => `${dir}/${file.replaceAll("\\", "/")}`)
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
}

const files = ["app", "components", "lib"].flatMap(sourceFiles).concat("proxy.ts");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("service role 사용 경계", () => {
  it("허용한 서버 모듈만 service 클라이언트를 가져온다", () => {
    const importers = files.filter((file) => /["'][^"']*supabase\/service["']/.test(read(file)));
    expect(importers.sort()).toEqual([...ALLOWED].sort());
  });

  it("service role 키는 service 클라이언트에서만 읽는다", () => {
    const readers = files.filter((file) => read(file).includes("SUPABASE_SERVICE_ROLE_KEY"));
    expect(readers).toEqual(["lib/supabase/service.ts"]);
  });

  it.each(ALLOWED)("%s 는 클라이언트 번들에 들어가지 않는다", (file) => {
    // server-only 모듈이거나, "use server" Action, 또는 "use client" 가 아닌 서버 화면
    expect(read(file)).not.toMatch(/^["']use client["']/m);
    if (file.startsWith("lib/")) expect(read(file)).toContain('import "server-only"');
  });
});
