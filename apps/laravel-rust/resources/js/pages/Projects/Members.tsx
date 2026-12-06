import { Form, Link, router } from '@inertiajs/react';

import { Field, FormError, buttonClass, inputClass, linkClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import { type Project, type Role, type UserRef, roleLabel } from '../../types';

type Member = { id: number; user: UserRef; role: Role };

export default function Members({ project, members }: { project: Project; members: Member[] }) {
    return (
        <App>
            <Link href={`/projects/${project.id}`} className={linkClass}>
                ← {project.name}
            </Link>
            <h1 className="text-2xl font-semibold">メンバー管理</h1>

            <ul data-testid="member-list" className="space-y-2">
                {members.map((member) => (
                    <li
                        key={member.id}
                        data-testid="member-item"
                        data-id={member.user.id}
                        className="flex items-center gap-3 rounded border border-slate-200 bg-white p-3"
                    >
                        <span className="font-medium">{member.user.name}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{roleLabel[member.role]}</span>
                        {member.role === 'member' && (
                            <button
                                type="button"
                                data-testid="member-remove"
                                className={`${subtleButtonClass} ml-auto`}
                                onClick={() => router.delete(`/projects/${project.id}/members/${member.id}`)}
                            >
                                削除
                            </button>
                        )}
                    </li>
                ))}
            </ul>

            <Form noValidate action={`/projects/${project.id}/members`} method="post" resetOnSuccess className="space-y-3 rounded border border-slate-200 bg-white p-4">
                {({ errors, processing }) => (
                    <>
                        <FormError errors={errors} />
                        <Field id="member-email" label="メンバーのメールアドレス">
                            <input id="member-email" data-testid="member-email" name="email" type="email" className={inputClass} />
                        </Field>
                        <button type="submit" data-testid="member-add" disabled={processing} className={buttonClass}>
                            メンバーを追加
                        </button>
                    </>
                )}
            </Form>
        </App>
    );
}
