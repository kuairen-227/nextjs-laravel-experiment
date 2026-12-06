import { Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { buttonClass, FormError, inputClass, Layout } from '../../components/Layout';

type Props = {
    project: { id: number; name: string };
    members: { id: number; name: string }[];
    issue?: { id: number; title: string; description: string | null; status: string; assigneeId: number | null };
};

export default function Form({ project, members, issue }: Props) {
    const form = useForm({
        title: issue?.title ?? '',
        description: issue?.description ?? '',
        status: issue?.status ?? 'Open',
        assignee_id: issue?.assigneeId != null ? String(issue.assigneeId) : '',
    });
    const base = `/projects/${project.id}`;

    function submit(e: FormEvent) {
        e.preventDefault();
        form.transform((d) => ({ ...d, assignee_id: d.assignee_id === '' ? null : Number(d.assignee_id) }));
        if (issue) form.put(`${base}/issues/${issue.id}`);
        else form.post(`${base}/issues`);
    }

    return (
        <Layout>
            <Link href={issue ? `${base}/issues/${issue.id}` : base} className="text-sm underline">
                ← {issue ? issue.title : project.name}
            </Link>
            <h1 className="my-3 text-2xl font-bold">{issue ? 'Issue編集' : 'Issue作成'}</h1>
            <FormError errors={form.errors} />
            <form noValidate onSubmit={submit} className="flex max-w-xl flex-col gap-3">
                <label>
                    タイトル
                    <input
                        data-testid="issue-title"
                        className={inputClass}
                        value={form.data.title}
                        onChange={(e) => form.setData('title', e.target.value)}
                    />
                </label>
                <label>
                    説明
                    <textarea
                        data-testid="issue-description"
                        rows={5}
                        className={inputClass}
                        value={form.data.description}
                        onChange={(e) => form.setData('description', e.target.value)}
                    />
                </label>
                <label>
                    状態
                    <select
                        data-testid="issue-status"
                        className={inputClass}
                        value={form.data.status}
                        onChange={(e) => form.setData('status', e.target.value)}
                    >
                        <option value="Open">Open</option>
                        <option value="Closed">Closed</option>
                    </select>
                </label>
                <label>
                    担当者
                    <select
                        data-testid="issue-assignee"
                        className={inputClass}
                        value={form.data.assignee_id}
                        onChange={(e) => form.setData('assignee_id', e.target.value)}
                    >
                        <option value="">未割当</option>
                        {members.map((m) => (
                            <option key={m.id} value={m.id}>
                                {m.name}
                            </option>
                        ))}
                    </select>
                </label>
                <button type="submit" data-testid="issue-save" className={buttonClass} disabled={form.processing}>
                    保存
                </button>
            </form>
        </Layout>
    );
}
