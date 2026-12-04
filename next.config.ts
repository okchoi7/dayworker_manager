import type { NextConfig } from "next";

// 모든 응답에 붙이는 보안 헤더. CSP 는 서명 이미지(data URL)와 테마 스크립트를 깨뜨리지 않도록
// 프레임 삽입 차단만 둔다.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // 개발 서버는 기본으로 Server Function 인자를 터미널에 출력한다. 주민번호, 계좌번호가 남지 않게 끈다.
  logging: { serverFunctions: false },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // 근로자 주소에는 접속 토큰이 있으므로 Referer 를 보내지 않는다. 뒤의 규칙이 앞의 값을 덮는다.
      { source: "/w/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
