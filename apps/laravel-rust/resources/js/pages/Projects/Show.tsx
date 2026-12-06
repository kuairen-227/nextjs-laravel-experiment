import { Link, router } from '@inertiajs/react';
import { useState } from 'react';

import { EmptyState, buttonClass, dangerButtonClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import { type Issue, type Project, roleLabel } from '../../types';

export default function Show({ project, issues }: { project: Project; issues: Issue[] }) {
    const [confirming, setConfirming] = useState(false);
    const isOwner = project.role === 'owner';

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

                <div data-testid="issue-list" className="space-y-2">
                    {issues.length === 0 && <EmptyState>Issueがありません。「Issueを作成」から最初のIssueを追加しましょう。</EmptyState>}
                    {issues.map((issue) => (
                        <Link
                            key={issue.id}
                            href={`/projects/${project.id}/issues/${issue.id}`}
                            data-testid="issue-item"
                            data-id={issue.id}
                            className="block rounded border border-slate-200 bg-white p-3 hover:border-blue-400"
                        >
                            <span className="font-medium">{issue.title}</span>
                            <span className="ml-3 rounded bg-slate-100 px-2 py-0.5 text-xs">{issue.status}</span>
                            <span className="ml-3 text-xs text-slate-500">更新 {issue.updated_at}</span>
                        </Link>
                    ))}
                </div>
            </section>
        </App>
    );
}
