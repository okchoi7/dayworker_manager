import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // 개발 서버는 기본으로 Server Function 인자를 터미널에 출력한다. 주민번호, 계좌번호가 남지 않게 끈다.
  logging: { serverFunctions: false },
};

export default nextConfig;
