import { Form, Link, router } from '@inertiajs/react';
import { useState } from 'react';

import { Field, FormError, buttonClass, dangerButtonClass, inputClass, linkClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import type { Comment, Issue, Project } from '../../types';

export default function Show({ project, issue, comments }: { project: Project; issue: Issue; comments: Comment[] }) {
    const [confirming, setConfirming] = useState(false);
    const base = `/projects/${project.id}/issues/${issue.id}`;

    return (
        <App>
            <Link href={`/projects/${project.id}`} className={linkClass}>
                ← {project.name}
            </Link>

            <section data-testid="issue-detail" className="space-y-4 rounded border border-slate-200 bg-white p-5">
                <h1 className="text-2xl font-semibold">{issue.title}</h1>
                <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
                    <dt className="text-slate-500">状態</dt>
                    <dd data-testid="issue-status-value">{issue.status}</dd>
                    <dt className="text-slate-500">担当者</dt>
                    <dd data-testid="issue-assignee">{issue.assignee?.name ?? '未割当'}</dd>
                    <dt className="text-slate-500">作成者</dt>
                    <dd>{issue.created_by.former ? '元メンバー' : issue.created_by.name}</dd>
                    <dt className="text-slate-500">作成日時</dt>
                    <dd>{issue.created_at}</dd>
                    <dt className="text-slate-500">更新日時</dt>
                    <dd>{issue.updated_at}</dd>
                </dl>
                <div>
                    <h2 className="mb-1 text-sm text-slate-500">説明</h2>
                    <p className="whitespace-pre-wrap">{issue.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <Link href={`${base}/edit`} data-testid="issue-edit" className={subtleButtonClass}>
                        編集
                    </Link>
                    {!confirming && (
                        <button type="button" data-testid="issue-delete" className={dangerButtonClass} onClick={() => setConfirming(true)}>
                            削除
                        </button>
                    )}
                </div>

                {confirming && (
                    <div role="alertdialog" aria-label="Issue削除の確認" className="space-y-3 rounded border border-red-300 bg-red-50 p-4">
                        <p className="text-sm text-red-800">このIssueを削除します。よろしいですか？</p>
                        <div className="flex gap-3">
                            <button type="button" data-testid="issue-delete-confirm" className={dangerButtonClass} onClick={() => router.delete(base)}>
                                削除する
                            </button>
                            <button type="button" data-testid="issue-delete-cancel" className={subtleButtonClass} onClick={() => setConfirming(false)}>
                                キャンセル
                            </button>
                        </div>
                    </div>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-xl font-semibold">コメント</h2>
                <ul data-testid="comment-list" className="space-y-2">
                    {comments.map((comment) => (
                        <li key={comment.id} data-testid="comment-item" data-id={comment.id} className="rounded border border-slate-200 bg-white p-3">
                            <p className="whitespace-pre-wrap">{comment.body}</p>
                            <p className="mt-1 text-xs text-slate-500">
                                {comment.author.former ? '元メンバー' : comment.author.name} ・ {comment.created_at}
                            </p>
                        </li>
                    ))}
                </ul>
                <Form action={`${base}/comments`} method="post" resetOnSuccess className="space-y-3 rounded border border-slate-200 bg-white p-4">
                    {({ errors, processing }) => (
                        <>
                            <FormError errors={errors} />
                            <Field id="comment-body" label="コメント">
                                <textarea id="comment-body" data-testid="comment-body" name="body" rows={3} className={inputClass} />
                            </Field>
                            <button type="submit" data-testid="comment-submit" disabled={processing} className={buttonClass}>
                                コメントを投稿
                            </button>
                        </>
                    )}
                </Form>
            </section>
        </App>
    );
}
