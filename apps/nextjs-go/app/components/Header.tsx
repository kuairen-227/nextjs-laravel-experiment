"use client";

import Link from "next/link";
import { useSession } from "./Session";

export function Header() {
  const { user, logout } = useSession();
  return (
    <header className="header">
      <Link href="/" className="brand">
        Issue Tracker
      </Link>
      {user && (
        <nav aria-label="共通ナビゲーション" className="nav">
          <Link href="/">プロジェクト一覧</Link>
          <Link href="/notifications" data-testid="notification-open">
            通知
          </Link>
          <span className="muted">ログイン中: {user.name}</span>
          <button type="button" data-testid="logout-button" onClick={() => void logout()}>
            ログアウト
          </button>
        </nav>
      )}
    </header>
  );
}
