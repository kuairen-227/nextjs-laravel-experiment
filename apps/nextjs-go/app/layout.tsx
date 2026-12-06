import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "./components/Session";
import { Header } from "./components/Header";

export const metadata: Metadata = {
  title: "Issue Tracker",
  description: "Issue Tracker（Next.js + Go route.go）",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <SessionProvider>
          <Header />
          <main className="main">{children}</main>
        </SessionProvider>
      </body>
    </html>
  );
}
