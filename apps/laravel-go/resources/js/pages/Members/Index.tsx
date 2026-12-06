import { Link, router, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { buttonClass, FormError, inputClass, Layout } from '../../components/Layout';

type Member = { id: number; name: string; email: string; isOwner: boolean };
type Props = { project: { id: number; name: string }; members: Member[]; canManage: boolean };

export default function Index({ project, members, canManage }: Props) {
    const form = useForm({ email: '' });
    const base = `/projects/${project.id}`;

    function submit(e: FormEvent) {
        e.preventDefault();
        form.post(`${base}/members`, { preserveScroll: true, onSuccess: () => form.reset() });
    }

    return (
        <Layout>
            <Link href={base} className="text-sm underline">
                ← {project.name}
            </Link>
            <h1 className="my-3 text-2xl font-bold">メンバー管理</h1>
            <ul data-testid="member-list" className="mb-6 flex flex-col gap-2">
                {members.map((m) => (
                    <li
                        key={m.id}
                        data-testid="member-item"
                        data-id={m.id}
                        className="flex items-center gap-3 rounded border p-3"
                    >
                        <span>{m.name}</span>
                        <span className="text-sm text-slate-600">{m.email}</span>
                        <span className="text-sm">{m.isOwner ? 'オーナー' : 'メンバー'}</span>
                        {canManage && !m.isOwner && (
                            <button
                                type="button"
                                data-testid="member-remove"
                                className="ml-auto rounded border px-2 py-1"
                                onClick={() => router.delete(`${base}/members/${m.id}`, { preserveScroll: true })}
                            >
                                削除
                            </button>
                        )}
                    </li>
                ))}
            </ul>
            {canManage ? (
                <form noValidate onSubmit={submit} className="flex max-w-md flex-col gap-3">
                    <h2 className="text-lg font-bold">メンバーを追加</h2>
                    <FormError errors={form.errors} />
                    <label>
                        メールアドレス
                        <input
                            data-testid="member-email"
                            className={inputClass}
                            value={form.data.email}
                            onChange={(e) => form.setData('email', e.target.value)}
                        />
                    </label>
                    <button type="submit" data-testid="member-add" className={buttonClass} disabled={form.processing}>
                        追加
                    </button>
                </form>
            ) : (
                <p className="text-slate-600">メンバーの管理はオーナーのみ行えます。</p>
            )}
        </Layout>
    );
}
