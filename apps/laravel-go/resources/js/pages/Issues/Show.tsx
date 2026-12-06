import { Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { ConfirmDelete } from '../../components/ConfirmDelete';
import { buttonClass, FormError, inputClass, Layout, linkButtonClass } from '../../components/Layout';

type Comment = { id: number; body: string; author: string; createdAt: string };
type Props = {
    project: { id: number; name: string };
    issue: {
        id: number;
        title: string;
        description: string | null;
        status: string;
        author: string;
        assignee: string | null;
        createdAt: string;
        updatedAt: string;
    };
    comments: Comment[];
};

export default function Show({ project, issue, comments }: Props) {
    const base = `/projects/${project.id}`;
    const url = `${base}/issues/${issue.id}`;
    const form = useForm({ body: '' });

    function submit(e: FormEvent) {
        e.preventDefault();
        form.post(`${url}/comments`, { preserveScroll: true, onSuccess: () => form.reset() });
    }

    return (
        <Layout>
            <Link href={base} className="text-sm underline">
                ← {project.name}
            </Link>
            <div data-testid="issue-detail" className="my-3">
                <h1 className="text-2xl font-bold">{issue.title}</h1>
                <p className="my-2 whitespace-pre-wrap">{issue.description}</p>
                <dl className="grid grid-cols-[8rem_1fr] gap-1 text-sm">
                    <dt>状態</dt>
                    <dd data-testid="issue-status-text">{issue.status}</dd>
                    <dt>担当者</dt>
                    <dd data-testid="issue-assignee-text">{issue.assignee ?? '未割当'}</dd>
                    <dt>作成者</dt>
                    <dd data-testid="issue-author">{issue.author}</dd>
                    <dt>作成日時</dt>
                    <dd>{issue.createdAt}</dd>
                    <dt>更新日時</dt>
                    <dd data-testid="issue-updated-at">{issue.updatedAt}</dd>
                </dl>
            </div>
            <div className="mb-6 flex gap-3">
                <Link href={`${url}/edit`} data-testid="issue-edit" className={linkButtonClass}>
                    編集
                </Link>
                <ConfirmDelete testid="issue-delete" url={url} label="削除" message="このIssueとコメントなどの関連データを削除します。よろしいですか？" />
            </div>

            <section>
                <h2 className="mb-2 text-xl font-bold">コメント</h2>
                <ul data-testid="comment-list" className="mb-4 flex flex-col gap-2">
                    {comments.map((c) => (
                        <li key={c.id} data-testid="comment-item" data-id={c.id} className="rounded border p-3">
                            <div className="text-sm text-slate-600">
                                {c.author} · {c.createdAt}
                            </div>
                            <p className="whitespace-pre-wrap">{c.body}</p>
                        </li>
                    ))}
                </ul>
                <form onSubmit={submit} className="flex max-w-xl flex-col gap-3">
                    <FormError errors={form.errors} />
                    <label>
                        コメント
                        <textarea data-testid="comment-body" rows={3} className={inputClass} value={form.data.body} onChange={(e) => form.setData('body', e.target.value)} />
                    </label>
                    <button type="submit" data-testid="comment-submit" className={buttonClass} disabled={form.processing}>
                        コメントを投稿
                    </button>
                </form>
            </section>
        </Layout>
    );
}
