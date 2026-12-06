import { Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { EmptyState, inputClass, Layout, linkButtonClass } from '../../components/Layout';

type Issue = { id: number; title: string; status: string; assignee: string | null };
type Props = {
    project: { id: number; name: string; description: string | null; owner: string };
    role: string;
    issues: Issue[];
    total: number;
    page: number;
    lastPage: number;
    filters: { q: string };
};

export default function Show({ project, role, issues, total, page, lastPage, filters }: Props) {
    const base = `/projects/${project.id}`;
    const [q, setQ] = useState(filters.q);
    const isOwner = role === 'Owner';

    function pageHref(p: number) {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (p > 1) params.set('page', String(p));
        const s = params.toString();
        return s ? `${base}?${s}` : base;
    }

    return (
        <Layout>
            <div data-testid="project-detail">
                <h1 className="text-2xl font-bold">{project.name}</h1>
                {project.description && <p className="text-slate-600">{project.description}</p>}
                <p className="my-2 text-sm">
                    オーナー: {project.owner} / あなたの役割: <span data-testid="project-role">{isOwner ? 'オーナー' : 'メンバー'}</span>
                </p>
                <div className="my-3 flex flex-wrap items-start gap-3">
                    <Link href={`${base}/members`} data-testid="project-members-open" className={linkButtonClass}>
                        メンバー
                    </Link>
                    {isOwner && (
                        <>
                            <Link href={`${base}/edit`} data-testid="project-edit" className={linkButtonClass}>
                                プロジェクトを編集
                            </Link>
                            <ConfirmDelete testid="project-delete" url={base} label="プロジェクトを削除" message="このプロジェクトと関連するデータをすべて削除します。よろしいですか？" />
                        </>
                    )}
                </div>
            </div>

            <section className="mt-6">
                <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-xl font-bold">Issue一覧</h2>
                    <Link href={`${base}/issues/create`} data-testid="issue-create" className={linkButtonClass}>
                        Issueを作成
                    </Link>
                </div>

                <form
                    role="search"
                    aria-label="Issue検索"
                    className="mb-3 flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.get(base, q ? { q } : {});
                    }}
                >
                    <label className="flex flex-1 items-center gap-2">
                        <span>検索</span>
                        <input data-testid="issue-search" className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} />
                    </label>
                    <button type="submit" data-testid="issue-search-submit" className="rounded border px-3 py-1">
                        検索
                    </button>
                </form>

                <div data-testid="issue-list">
                    {issues.length === 0 && (
                        <EmptyState>{filters.q ? '条件に一致するIssueはありません。' : 'Issueがありません。「Issueを作成」から追加してください。'}</EmptyState>
                    )}
                    <ul className="flex flex-col gap-2">
                        {issues.map((i) => (
                            <li key={i.id} data-testid="issue-item" data-id={i.id} className="rounded border p-3">
                                <Link href={`${base}/issues/${i.id}`} className="font-semibold underline">
                                    {i.title}
                                </Link>
                                <span className="ml-3 rounded bg-slate-200 px-2 text-sm">{i.status}</span>
                                <span className="ml-3 text-sm text-slate-600">担当: {i.assignee ?? '未割当'}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                {lastPage > 1 && (
                    <nav data-testid="issue-pagination" aria-label="ページ移動" className="mt-4 flex items-center gap-4">
                        {page > 1 ? (
                            <Link href={pageHref(page - 1)} data-testid="issue-page-previous">
                                前へ
                            </Link>
                        ) : null}
                        <span>
                            {page} / {lastPage}ページ（全{total}件）
                        </span>
                        {page < lastPage ? (
                            <Link href={pageHref(page + 1)} data-testid="issue-page-next">
                                次へ
                            </Link>
                        ) : null}
                    </nav>
                )}
            </section>
        </Layout>
    );
}
