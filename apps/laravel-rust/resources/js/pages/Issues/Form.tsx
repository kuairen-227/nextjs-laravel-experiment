import { Form, Link } from '@inertiajs/react';

import { Field, FormError, buttonClass, inputClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import type { Issue, Project, UserRef } from '../../types';

export default function IssueForm({ project, issue, members }: { project: Project; issue?: Issue; members: UserRef[] }) {
    const editing = issue !== undefined;
    const base = `/projects/${project.id}/issues`;

    return (
        <App>
            <h1 className="text-2xl font-semibold">{editing ? 'Issueを編集' : 'Issueを作成'}</h1>
            <p className="text-sm text-slate-600">プロジェクト: {project.name}</p>
            <Form noValidate
                action={editing ? `${base}/${issue.id}` : base}
                method={editing ? 'put' : 'post'}
                className="space-y-4 rounded border border-slate-200 bg-white p-5"
            >
                {({ errors, processing }) => (
                    <>
                        <FormError errors={errors} />
                        <Field id="issue-title" label="タイトル">
                            <input id="issue-title" data-testid="issue-title" name="title" type="text" defaultValue={issue?.title ?? ''} className={inputClass} />
                        </Field>
                        <Field id="issue-description" label="説明">
                            <textarea
                                id="issue-description"
                                data-testid="issue-description"
                                name="description"
                                rows={5}
                                defaultValue={issue?.description ?? ''}
                                className={inputClass}
                            />
                        </Field>
                        <Field id="issue-status" label="状態">
                            <select id="issue-status" data-testid="issue-status" name="status" defaultValue={issue?.status ?? 'Open'} className={inputClass}>
                                <option value="Open">Open</option>
                                <option value="Closed">Closed</option>
                            </select>
                        </Field>
                        <Field id="issue-assignee" label="担当者">
                            <select
                                id="issue-assignee"
                                data-testid="issue-assignee"
                                name="assignee_id"
                                defaultValue={issue?.assignee?.id ?? ''}
                                className={inputClass}
                            >
                                <option value="">未割当</option>
                                {members.map((member) => (
                                    <option key={member.id} value={member.id}>
                                        {member.name}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <div className="flex gap-3">
                            <button type="submit" data-testid="issue-save" disabled={processing} className={buttonClass}>
                                保存
                            </button>
                            <Link href={editing ? `${base}/${issue.id}` : `/projects/${project.id}`} className={subtleButtonClass}>
                                キャンセル
                            </Link>
                        </div>
                    </>
                )}
            </Form>
        </App>
    );
}
