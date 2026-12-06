import { Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { buttonClass, FormError, inputClass, Layout } from '../../components/Layout';

type Props = { project?: { id: number; name: string; description: string | null } };

export default function Form({ project }: Props) {
    const form = useForm({ name: project?.name ?? '', description: project?.description ?? '' });

    function submit(e: FormEvent) {
        e.preventDefault();
        if (project) form.put(`/projects/${project.id}`);
        else form.post('/projects');
    }

    return (
        <Layout>
            <h1 className="mb-4 text-2xl font-bold">{project ? 'プロジェクト編集' : 'プロジェクト作成'}</h1>
            <FormError errors={form.errors} />
            <form noValidate onSubmit={submit} className="flex max-w-lg flex-col gap-3">
                <label>
                    プロジェクト名
                    <input
                        data-testid="project-name"
                        className={inputClass}
                        value={form.data.name}
                        onChange={(e) => form.setData('name', e.target.value)}
                    />
                </label>
                <label>
                    説明
                    <textarea
                        data-testid="project-description"
                        className={inputClass}
                        value={form.data.description}
                        onChange={(e) => form.setData('description', e.target.value)}
                    />
                </label>
                <div className="flex gap-3">
                    <button type="submit" data-testid="project-save" className={buttonClass} disabled={form.processing}>
                        保存
                    </button>
                    <Link href={project ? `/projects/${project.id}` : '/'}>キャンセル</Link>
                </div>
            </form>
        </Layout>
    );
}
