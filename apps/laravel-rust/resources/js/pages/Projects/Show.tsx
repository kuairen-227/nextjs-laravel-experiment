import { Link, router } from '@inertiajs/react';
import { useState } from 'react';

import { EmptyState, Field, buttonClass, inputClass, linkClass, dangerButtonClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import { type Filters, type Issue, type Label, type Paged, type Project, type UserRef, roleLabel } from '../../types';

type Props = { project: Project; issues: Paged<Issue>; filters: Filters; labels: Label[]; members: UserRef[] };

export default function Show({ project, issues, filters, labels, members }: Props) {
    const q = filters.q;
    const [confirming, setConfirming] = useState(false);
    const isOwner = project.role === 'owner';
    const base = `/projects/${project.id}`;
    const [keyword, setKeyword] = useState(q ?? '');
    const search = (term: string) => router.get(base, term ? { q: term } : {}, { preserveState: true, preserveScroll: true });
    const goTo = (page: number) => router.get(base, { ...activeFilters(filters), page });

    return (
        <App>
            <section data-testid="project-detail" className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-2xl font-semibold">{project.name}</h1>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">あなたの役割: {roleLabel[project.role]}</span>
                </div>
                {project.description && <p className="text-slate-700">{project.description}</p>}
                <p className="text-sm text-slate-600">オーナー: {project.owner?.name}</p>

                {isOwner && (
                    <div className="flex flex-wrap items-center gap-3">
                        <Link href={`/projects/${project.id}/edit`} data-testid="project-edit" className={subtleButtonClass}>
                            プロジェクトを編集
                        </Link>
                        <Link href={`/projects/${project.id}/members`} data-testid="project-members-open" className={subtleButtonClass}>
                            メンバー管理
                        </Link>
                        {!confirming && (
                            <button type="button" data-testid="project-delete" className={dangerButtonClass} onClick={() => setConfirming(true)}>
                                プロジェクトを削除
                            </button>
                        )}
                    </div>
                )}

                {isOwner && confirming && (
                    <div role="alertdialog" aria-label="プロジェクト削除の確認" className="space-y-3 rounded border border-red-300 bg-red-50 p-4">
                        <p className="text-sm text-red-800">このプロジェクトとすべてのIssueを削除します。よろしいですか？</p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                data-testid="project-delete-confirm"
                                className={dangerButtonClass}
                                onClick={() => router.delete(`/projects/${project.id}`)}
                            >
                                削除する
                            </button>
                            <button type="button" data-testid="project-delete-cancel" className={subtleButtonClass} onClick={() => setConfirming(false)}>
                                キャンセル
                            </button>
                        </div>
                    </div>
                )}
            </section>

            <section className="space-y-3">
                <div className="flex items-center justify-between">
                    <h2 className="text-xl font-semibold">Issue一覧</h2>
                    <Link href={`/projects/${project.id}/issues/create`} data-testid="issue-create" className={buttonClass}>
                        Issueを作成
                    </Link>
                </div>

                <Link href={`${base}/labels`} data-testid="label-management-open" className={linkClass}>
                    ラベル管理
                </Link>

                <form noValidate
                    role="search"
                    className="flex gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        search(keyword);
                    }}
                >
                    <label htmlFor="issue-search" className="sr-only">
                        タイトル・説明を検索
                    </label>
                    <input
                        id="issue-search"
                        data-testid="issue-search"
                        name="q"
                        type="search"
                        placeholder="タイトル・説明を検索"
                        value={keyword}
                        onChange={(event) => setKeyword(event.target.value)}
                        className={inputClass}
                    />
                    <button type="submit" data-testid="issue-search-submit" className={subtleButtonClass}>
                        検索
                    </button>
                </form>

                <form noValidate
                    aria-label="絞り込み"
                    className="grid gap-3 rounded border border-slate-200 bg-white p-4 sm:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const data = new FormData(event.currentTarget);
                        const params: Record<string, string> = {};
                        for (const key of ['q', 'status', 'assignee', 'label']) {
                            const value = data.get(key);
                            if (value) params[key] = String(value);
                        }
                        if (data.get('unassigned')) params.unassigned = '1';
                        router.get(base, params);
                    }}
                    key={JSON.stringify(filters)}
                >
                    <Field id="filter-keyword" label="キーワード">
                        <input id="filter-keyword" data-testid="filter-keyword" name="q" type="text" defaultValue={filters.q ?? ''} className={inputClass} />
                    </Field>
                    <Field id="filter-status" label="状態">
                        <select id="filter-status" data-testid="filter-status" name="status" defaultValue={filters.status ?? ''} className={inputClass}>
                            <option value="">すべて</option>
                            <option value="Open">Open</option>
                            <option value="Closed">Closed</option>
                        </select>
                    </Field>
                    <Field id="filter-assignee" label="担当者">
                        <select id="filter-assignee" data-testid="filter-assignee" name="assignee" defaultValue={filters.assignee ?? ''} className={inputClass}>
                            <option value="">指定なし</option>
                            {members.map((member) => (
                                <option key={member.id} value={member.id}>
                                    {member.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field id="filter-label" label="ラベル">
                        <select id="filter-label" data-testid="filter-label" name="label" defaultValue={filters.label ?? ''} className={inputClass}>
                            <option value="">指定なし</option>
                            {labels.map((label) => (
                                <option key={label.id} value={label.id}>
                                    {label.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                        <input data-testid="filter-unassigned" name="unassigned" type="checkbox" defaultChecked={filters.unassigned} />
                        担当者なし
                    </label>
                    <div className="flex gap-3 sm:col-span-2">
                        <button type="submit" data-testid="filter-apply" className={buttonClass}>
                            絞り込む
                        </button>
                        <button type="button" data-testid="filter-clear" className={subtleButtonClass} onClick={() => router.get(base)}>
                            条件をクリア
                        </button>
                    </div>
                </form>

                <div data-testid="issue-list" className="space-y-2">
                    {issues.items.length === 0 && (
                        <EmptyState>
                            {Object.keys(activeFilters(filters)).length > 0 ? '条件に一致するIssueがありません。' : 'Issueがありません。「Issueを作成」から最初のIssueを追加しましょう。'}
                        </EmptyState>
                    )}
                    {issues.items.map((issue) => (
                        <Link
                            key={issue.id}
                            href={`/projects/${project.id}/issues/${issue.id}`}
                            data-testid="issue-item"
                            data-id={issue.id}
                            className="block rounded border border-slate-200 bg-white p-3 hover:border-blue-400"
                        >
                            <span className="font-medium">{issue.title}</span>
                            <span className="ml-3 rounded bg-slate-100 px-2 py-0.5 text-xs">{issue.status}</span>
                            {issue.labels.map((label) => (
                                <span key={label.id} className="ml-2 rounded px-2 py-0.5 text-xs text-slate-900" style={{ backgroundColor: label.color }}>
                                    {label.name}
                                </span>
                            ))}
                            <span className="ml-3 text-xs text-slate-600">担当: {issue.assignee?.name ?? '未割当'}</span>
                            <span className="ml-3 text-xs text-slate-500">更新 {issue.updated_at}</span>
                        </Link>
                    ))}
                </div>

                {issues.last_page > 1 && (
                    <nav data-testid="issue-pagination" aria-label="ページ移動" className="flex items-center gap-3">
                        <button
                            type="button"
                            data-testid="issue-page-previous"
                            disabled={issues.current_page <= 1}
                            className={subtleButtonClass}
                            onClick={() => goTo(issues.current_page - 1)}
                        >
                            前のページ
                        </button>
                        <span className="text-sm text-slate-600">
                            {issues.current_page} / {issues.last_page} ページ（全{issues.total}件）
                        </span>
                        <button
                            type="button"
                            data-testid="issue-page-next"
                            disabled={issues.current_page >= issues.last_page}
                            className={subtleButtonClass}
                            onClick={() => goTo(issues.current_page + 1)}
                        >
                            次のページ
                        </button>
                    </nav>
                )}
            </section>
        </App>
    );
}

function activeFilters(filters: Filters): Record<string, string> {
    const params: Record<string, string> = {};
    if (filters.q) params.q = filters.q;
    if (filters.status) params.status = filters.status;
    if (filters.assignee) params.assignee = String(filters.assignee);
    if (filters.label) params.label = String(filters.label);
    if (filters.unassigned) params.unassigned = '1';
    return params;
}
