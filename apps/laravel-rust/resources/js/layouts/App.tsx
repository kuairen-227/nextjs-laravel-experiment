import { Link, router, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';

import { linkClass, subtleButtonClass } from '../components/ui';
import type { UserRef } from '../types';

export default function App({ children }: { children: ReactNode }) {
    const { auth } = usePage<{ auth: UserRef | null }>().props;

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900">
            <header className="border-b border-slate-200 bg-white">
                <nav aria-label="メインナビゲーション" className="mx-auto flex max-w-4xl items-center gap-4 px-4 py-3">
                    <Link href="/" className="font-semibold">
                        Issue Tracker
                    </Link>
                    <Link href="/" className={linkClass}>
                        プロジェクト一覧
                    </Link>
                    <Link href="/notifications" data-testid="notification-open" className={linkClass}>
                        通知
                    </Link>
                    <span className="ml-auto text-sm text-slate-600" data-testid="current-user">
                        {auth?.name}
                    </span>
                    <button type="button" data-testid="logout-button" className={subtleButtonClass} onClick={() => router.post('/logout')}>
                        ログアウト
                    </button>
                </nav>
            </header>
            <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">{children}</main>
        </div>
    );
}
