import "server-only";
import QRCode from "qrcode";

type BaseUrlEnv = Partial<
  Record<"APP_BASE_URL" | "VERCEL_PROJECT_PRODUCTION_URL" | "NODE_ENV", string>
>;

/**
 * QR에 담을 서비스 주소(origin). 인쇄한 QR은 고칠 수 없으므로 요청의 Host 헤더를 쓰지 않는다.
 * APP_BASE_URL -> Vercel 운영 도메인 -> 개발 환경 localhost. 정할 수 없으면 throw.
 */
export function getAppBaseUrl(env: BaseUrlEnv = process.env): string {
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const configured = env.APP_BASE_URL?.trim() || (vercel && `https://${vercel}`);
  if (!configured) {
    if (env.NODE_ENV === "development") return "http://localhost:3000";
    throw new Error("APP_BASE_URL 환경변수가 설정되지 않았습니다.");
  }
  const url = URL.parse(configured);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new Error("APP_BASE_URL은 http(s) 주소여야 합니다.");
  }
  return url.origin;
}

/** 근로자 진입 주소. */
export function buildWorkerUrl(base: string, token: string): string {
  return `${base}/w/${token}`;
}

/** 화면 표시, 저장, 인쇄에 함께 쓰는 PNG(data URL). */
export function createQrPngDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, { width: 1024, margin: 4, errorCorrectionLevel: "M" });
}
