import { Form, Link } from '@inertiajs/react';

import { Field, FormError, buttonClass, inputClass, subtleButtonClass } from '../../components/ui';
import App from '../../layouts/App';
import type { Project } from '../../types';

export default function ProjectForm({ project }: { project?: Project }) {
    const editing = project !== undefined;

    return (
        <App>
            <h1 className="text-2xl font-semibold">{editing ? 'プロジェクトを編集' : 'プロジェクトを作成'}</h1>
            <Form noValidate
                action={editing ? `/projects/${project.id}` : '/projects'}
                method={editing ? 'put' : 'post'}
                className="space-y-4 rounded border border-slate-200 bg-white p-5"
            >
                {({ errors, processing }) => (
                    <>
                        <FormError errors={errors} />
                        <Field id="project-name" label="プロジェクト名">
                            <input
                                id="project-name"
                                data-testid="project-name"
                                name="name"
                                type="text"
                                defaultValue={project?.name ?? ''}
                                className={inputClass}
                            />
                        </Field>
                        <Field id="project-description" label="説明">
                            <textarea
                                id="project-description"
                                data-testid="project-description"
                                name="description"
                                rows={4}
                                defaultValue={project?.description ?? ''}
                                className={inputClass}
                            />
                        </Field>
                        <div className="flex gap-3">
                            <button type="submit" data-testid="project-save" disabled={processing} className={buttonClass}>
                                保存
                            </button>
                            <Link href={editing ? `/projects/${project.id}` : '/'} className={subtleButtonClass}>
                                キャンセル
                            </Link>
                        </div>
                    </>
                )}
            </Form>
        </App>
    );
}
