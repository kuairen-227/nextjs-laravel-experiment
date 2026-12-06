import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js native language support (experimental): app/**/route.go
  experimental: { goRoutes: true },
  // 保護画面をbfcache/共有キャッシュに残さない（ログアウト後の戻る操作対策）。静的アセットは対象外。
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image|favicon.ico).*)",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
