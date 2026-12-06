import { Link, router, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { buttonClass, FormError, inputClass, Layout } from '../../components/Layout';

type Label = { id: number; name: string; color: string };
type Props = { project: { id: number; name: string }; labels: Label[]; colors: string[] };

const colorNames: Record<string, string> = {
    '#d73a4a': '赤',
    '#e99695': '桃',
    '#fbca04': '黄',
    '#0e8a16': '緑',
    '#1d76db': '青',
    '#5319e7': '紫',
    '#6a737d': '灰',
    '#c5def5': '水色',
};

export default function Index({ project, labels, colors }: Props) {
    const base = `/projects/${project.id}`;
    const form = useForm({ name: '', color: colors[0] });

    function submit(e: FormEvent) {
        e.preventDefault();
        form.post(`${base}/labels`, { preserveScroll: true, onSuccess: () => form.reset('name') });
    }

    return (
        <Layout>
            <Link href={base} className="text-sm underline">
                ← {project.name}
            </Link>
            <h1 className="my-3 text-2xl font-bold">ラベル管理</h1>
            <ul data-testid="label-list" className="mb-6 flex flex-col gap-2">
                {labels.length === 0 && (
                    <li className="text-sm text-slate-600">ラベルがありません。下のフォームから作成してください。</li>
                )}
                {labels.map((l) => (
                    <li
                        key={l.id}
                        data-testid="label-item"
                        data-id={l.id}
                        className="flex items-center gap-3 rounded border p-3"
                    >
                        <span
                            className="inline-block h-4 w-4 rounded-full"
                            style={{ backgroundColor: l.color }}
                            aria-hidden="true"
                        />
                        <span>{l.name}</span>
                        <button
                            type="button"
                            data-testid="label-delete"
                            className="ml-auto rounded border px-2 py-1"
                            onClick={() => router.delete(`${base}/labels/${l.id}`, { preserveScroll: true })}
                        >
                            削除
                        </button>
                    </li>
                ))}
            </ul>
            <form noValidate onSubmit={submit} className="flex max-w-md flex-col gap-3">
                <h2 className="text-lg font-bold">ラベルを作成</h2>
                <FormError errors={form.errors} />
                <label>
                    ラベル名
                    <input
                        data-testid="label-name"
                        className={inputClass}
                        value={form.data.name}
                        onChange={(e) => form.setData('name', e.target.value)}
                    />
                </label>
                <label>
                    色
                    <select
                        data-testid="label-color"
                        className={inputClass}
                        value={form.data.color}
                        onChange={(e) => form.setData('color', e.target.value)}
                    >
                        {colors.map((c) => (
                            <option key={c} value={c}>
                                {colorNames[c] ?? c}
                            </option>
                        ))}
                    </select>
                </label>
                <button type="submit" data-testid="label-create" className={buttonClass} disabled={form.processing}>
                    作成
                </button>
            </form>
        </Layout>
    );
}
