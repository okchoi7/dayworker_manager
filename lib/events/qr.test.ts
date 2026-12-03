import { describe, expect, it } from "vitest";

import { buildWorkerUrl, createQrPngDataUrl, getAppBaseUrl } from "./qr";
import { generateQrToken } from "./token";

describe("getAppBaseUrl", () => {
  const vercel = "app.vercel.app";

  it.each([
    [{ APP_BASE_URL: "https://work.example.com/", VERCEL_PROJECT_PRODUCTION_URL: vercel }, "https://work.example.com"],
    [{ APP_BASE_URL: " http://192.168.0.10:3000 " }, "http://192.168.0.10:3000"],
    [{ APP_BASE_URL: "", VERCEL_PROJECT_PRODUCTION_URL: vercel }, "https://app.vercel.app"],
    [{ NODE_ENV: "development" }, "http://localhost:3000"],
  ])("%j -> %s", (env, expected) => {
    expect(getAppBaseUrl(env)).toBe(expected);
  });

  it.each([
    { NODE_ENV: "production" },
    {},
    { APP_BASE_URL: "work.example.com", NODE_ENV: "development" },
    { APP_BASE_URL: "ftp://work.example.com" },
  ])("%j 는 오류", (env) => {
    expect(() => getAppBaseUrl(env)).toThrow("APP_BASE_URL");
  });
});

describe("QR 이미지", () => {
  it("근로자 주소는 /w/{token}", () => {
    expect(buildWorkerUrl("https://work.example.com", "abc")).toBe("https://work.example.com/w/abc");
  });

  it("1024px 안팎의 PNG data URL을 만든다", async () => {
    const dataUrl = await createQrPngDataUrl(
      buildWorkerUrl("https://work.example.com", generateQrToken()),
    );
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    // PNG IHDR의 너비(16~19바이트)
    const width = Buffer.from(dataUrl.split(",")[1], "base64").readUInt32BE(16);
    expect(width).toBeGreaterThan(900);
    expect(width).toBeLessThanOrEqual(1024);
  });
});
