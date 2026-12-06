import { Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { EmptyState, inputClass, Layout, linkButtonClass } from '../../components/Layout';

type Issue = {
    id: number;
    title: string;
    status: string;
    assignee: string | null;
    labels: { id: number; name: string; color: string }[];
};
type Filters = { q: string; status: string; assignee: number; unassigned: boolean; label: number };
type Props = {
    project: { id: number; name: string; description: string | null; owner: string };
    role: string;
    issues: Issue[];
    total: number;
    page: number;
    lastPage: number;
    filters: Filters;
    members: { id: number; name: string }[];
    labels: { id: number; name: string; color: string }[];
};

export default function Show({ project, role, issues, total, page, lastPage, filters, members, labels }: Props) {
    const base = `/projects/${project.id}`;
    const [q, setQ] = useState(filters.q);
    const [f, setF] = useState({
        q: filters.q,
        status: filters.status,
        assignee: filters.assignee ? String(filters.assignee) : '',
        unassigned: filters.unassigned,
        label: filters.label ? String(filters.label) : '',
    });
    const isOwner = role === 'Owner';

    function pageHref(p: number) {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (filters.status) params.set('status', filters.status);
        if (filters.assignee) params.set('assignee', String(filters.assignee));
        if (filters.unassigned) params.set('unassigned', '1');
        if (filters.label) params.set('label', String(filters.label));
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
                    オーナー: {project.owner} / あなたの役割:{' '}
                    <span data-testid="project-role">{isOwner ? 'オーナー' : 'メンバー'}</span>
                </p>
                <div className="my-3 flex flex-wrap items-start gap-3">
                    <Link href={`${base}/labels`} data-testid="label-management-open" className={linkButtonClass}>
                        ラベル管理
                    </Link>
                    <Link href={`${base}/members`} data-testid="project-members-open" className={linkButtonClass}>
                        メンバー
                    </Link>
                    {isOwner && (
                        <>
                            <Link href={`${base}/edit`} data-testid="project-edit" className={linkButtonClass}>
                                プロジェクトを編集
                            </Link>
                            <ConfirmDelete
                                testid="project-delete"
                                url={base}
                                label="プロジェクトを削除"
                                message="このプロジェクトと関連するデータをすべて削除します。よろしいですか？"
                            />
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
                    noValidate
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
                        <input
                            data-testid="issue-search"
                            className={inputClass}
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                        />
                    </label>
                    <button type="submit" data-testid="issue-search-submit" className="rounded border px-3 py-1">
                        検索
                    </button>
                </form>

                <form
                    noValidate
                    aria-label="絞り込み"
                    className="mb-3 grid grid-cols-2 gap-2 rounded border p-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const params: Record<string, string> = {};
                        if (f.q) params.q = f.q;
                        if (f.status) params.status = f.status;
                        if (f.assignee) params.assignee = f.assignee;
                        if (f.unassigned) params.unassigned = '1';
                        if (f.label) params.label = f.label;
                        router.get(base, params);
                    }}
                >
                    <label>
                        キーワード
                        <input
                            data-testid="filter-keyword"
                            className={inputClass}
                            value={f.q}
                            onChange={(e) => setF({ ...f, q: e.target.value })}
                        />
                    </label>
                    <label>
                        状態
                        <select
                            data-testid="filter-status"
                            className={inputClass}
                            value={f.status}
                            onChange={(e) => setF({ ...f, status: e.target.value })}
                        >
                            <option value="">指定なし</option>
                            <option value="Open">Open</option>
                            <option value="Closed">Closed</option>
                        </select>
                    </label>
                    <label>
                        担当者
                        <select
                            data-testid="filter-assignee"
                            className={inputClass}
                            value={f.assignee}
                            onChange={(e) => setF({ ...f, assignee: e.target.value })}
                        >
                            <option value="">指定なし</option>
                            {members.map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        ラベル
                        <select
                            data-testid="filter-label"
                            className={inputClass}
                            value={f.label}
                            onChange={(e) => setF({ ...f, label: e.target.value })}
                        >
                            <option value="">指定なし</option>
                            {labels.map((l) => (
                                <option key={l.id} value={l.id}>
                                    {l.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            data-testid="filter-unassigned"
                            checked={f.unassigned}
                            onChange={(e) => setF({ ...f, unassigned: e.target.checked })}
                        />
                        担当者なし
                    </label>
                    <div className="flex gap-2">
                        <button type="submit" data-testid="filter-apply" className="rounded border px-3 py-1">
                            絞り込む
                        </button>
                        <button
                            type="button"
                            data-testid="filter-clear"
                            className="rounded border px-3 py-1"
                            onClick={() => {
                                setF({ q: '', status: '', assignee: '', unassigned: false, label: '' });
                                setQ('');
                                router.get(base, {});
                            }}
                        >
                            条件をクリア
                        </button>
                    </div>
                </form>

                <div data-testid="issue-list">
                    {issues.length === 0 && (
                        <EmptyState>
                            {filters.q || filters.status || filters.assignee || filters.unassigned || filters.label
                                ? '条件に一致するIssueはありません。'
                                : 'Issueがありません。「Issueを作成」から追加してください。'}
                        </EmptyState>
                    )}
                    <ul className="flex flex-col gap-2">
                        {issues.map((i) => (
                            <li key={i.id}>
                                <Link
                                    href={`${base}/issues/${i.id}`}
                                    data-testid="issue-item"
                                    data-id={i.id}
                                    className="block rounded border p-3"
                                >
                                    <span className="font-semibold underline">{i.title}</span>
                                    <span className="ml-3 rounded bg-slate-200 px-2 text-sm">{i.status}</span>
                                    <span className="ml-3 text-sm text-slate-600">担当: {i.assignee ?? '未割当'}</span>
                                    {i.labels.map((l) => (
                                        <span
                                            key={l.id}
                                            className="ml-2 rounded px-2 text-sm"
                                            style={{ border: `1px solid ${l.color}` }}
                                        >
                                            {l.name}
                                        </span>
                                    ))}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>

                {lastPage > 1 && (
                    <nav
                        data-testid="issue-pagination"
                        aria-label="ページ移動"
                        className="mt-4 flex items-center gap-4"
                    >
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
