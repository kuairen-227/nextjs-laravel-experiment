import { Link, router, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import type { SharedProps } from '../types';

export function Layout({ children }: { children: ReactNode }) {
    const { user } = usePage<SharedProps>().props;

    return (
        <div className="mx-auto max-w-4xl p-6 text-slate-900">
            <header className="mb-6 flex items-center justify-between border-b pb-3">
                <nav aria-label="共通ナビゲーション" className="flex items-center gap-4">
                    <Link href="/" className="font-bold">
                        Issue Tracker
                    </Link>
                    {user && <Link href="/">プロジェクト一覧</Link>}
                    {user && (
                        <Link href="/notifications" data-testid="notification-open">
                            通知
                        </Link>
                    )}
                </nav>
                <div className="flex items-center gap-3">
                    {user ? (
                        <>
                            <span data-testid="current-user">{user.name}</span>
                            <button
                                type="button"
                                data-testid="logout-button"
                                className="rounded border px-3 py-1"
                                onClick={() => router.post('/logout')}
                            >
                                ログアウト
                            </button>
                        </>
                    ) : (
                        <>
                            <Link href="/login">ログイン</Link>
                            <Link href="/register">新規登録</Link>
                        </>
                    )}
                </div>
            </header>
            <main>{children}</main>
        </div>
    );
}

export function FormError({ errors }: { errors: Record<string, string | undefined> }) {
    const messages = Object.values(errors).filter(Boolean);
    if (messages.length === 0) return null;

    return (
        <div
            data-testid="form-error"
            role="alert"
            className="mb-3 rounded border border-red-400 bg-red-50 p-3 text-red-800"
        >
            <ul>
                {messages.map((m) => (
                    <li key={m}>{m}</li>
                ))}
            </ul>
        </div>
    );
}

export function EmptyState({ children }: { children: ReactNode }) {
    return (
        <p data-testid="empty-state" className="rounded border border-dashed p-4 text-slate-600">
            {children}
        </p>
    );
}

export const inputClass = 'w-full rounded border px-2 py-1';
export const buttonClass = 'rounded bg-slate-800 px-3 py-1 text-white';
export const linkButtonClass = 'inline-block rounded border px-3 py-1';
