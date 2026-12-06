import { Link } from '@inertiajs/react';

import { EmptyState, buttonClass } from '../../components/ui';
import App from '../../layouts/App';
import { type Project, roleLabel } from '../../types';

export default function Index({ projects }: { projects: Project[] }) {
    return (
        <App>
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold">プロジェクト一覧</h1>
                <Link href="/projects/create" data-testid="project-create" className={buttonClass}>
                    プロジェクトを作成
                </Link>
            </div>

            <div data-testid="project-list" className="space-y-3">
                {projects.length === 0 && (
                    <EmptyState>プロジェクトがありません。「プロジェクトを作成」から最初のプロジェクトを作りましょう。</EmptyState>
                )}
                {projects.map((project) => (
                    <Link
                        key={project.id}
                        href={`/projects/${project.id}`}
                        data-testid="project-item"
                        data-id={project.id}
                        className="block rounded border border-slate-200 bg-white p-4 hover:border-blue-400"
                    >
                        <span className="font-medium">{project.name}</span>
                        <span className="ml-3 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{roleLabel[project.role]}</span>
                        {project.description && <p className="mt-1 text-sm text-slate-600">{project.description}</p>}
                    </Link>
                ))}
            </div>
        </App>
    );
}
