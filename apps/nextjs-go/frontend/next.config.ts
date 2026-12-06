import type { NextConfig } from "next";

// ブラウザは Next.js (8301) にのみ接続し、/api/* は Go バックエンドへ転送する（同一オリジン）。
const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8302";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  async headers() {
    return [
      {
        // 保護対象画面をブラウザのキャッシュ／bfcacheに残さない（ログアウト後の戻る操作対策）
        source: "/((?!_next/static|_next/image|favicon.ico).*)",
        headers: [
          { key: "Cache-Control", value: "no-store, must-revalidate" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
