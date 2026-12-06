import { Form, Link, router } from '@inertiajs/react';

import { Field, FormError, buttonClass, inputClass, linkClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import type { Label, Project } from '../../types';

export default function Labels({ project, labels, palette }: { project: Project; labels: Label[]; palette: { value: string; name: string }[] }) {
    return (
        <App>
            <Link href={`/projects/${project.id}`} className={linkClass}>
                ← {project.name}
            </Link>
            <h1 className="text-2xl font-semibold">ラベル管理</h1>

            <ul data-testid="label-list" className="space-y-2">
                {labels.map((label) => (
                    <li key={label.id} data-testid="label-item" data-id={label.id} className="flex items-center gap-3 rounded border border-slate-200 bg-white p-3">
                        <span className="rounded px-2 py-0.5 text-sm text-slate-900" style={{ backgroundColor: label.color }}>
                            {label.name}
                        </span>
                        <button
                            type="button"
                            data-testid="label-delete"
                            className={`${subtleButtonClass} ml-auto`}
                            onClick={() => router.delete(`/projects/${project.id}/labels/${label.id}`)}
                        >
                            削除
                        </button>
                    </li>
                ))}
                {labels.length === 0 && <li className="text-sm text-slate-600">ラベルはまだありません。</li>}
            </ul>

            <Form noValidate action={`/projects/${project.id}/labels`} method="post" resetOnSuccess className="space-y-3 rounded border border-slate-200 bg-white p-4">
                {({ errors, processing }) => (
                    <>
                        <FormError errors={errors} />
                        <Field id="label-name" label="ラベル名">
                            <input id="label-name" data-testid="label-name" name="name" type="text" className={inputClass} />
                        </Field>
                        <Field id="label-color" label="色">
                            <select id="label-color" data-testid="label-color" name="color" defaultValue={palette[0]?.value} className={inputClass}>
                                {palette.map((color) => (
                                    <option key={color.value} value={color.value}>
                                        {color.name}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <button type="submit" data-testid="label-create" disabled={processing} className={buttonClass}>
                            ラベルを作成
                        </button>
                    </>
                )}
            </Form>
        </App>
    );
}
