import { Link } from '@inertiajs/react';
import { EmptyState, Layout, linkButtonClass } from '../../components/Layout';

type Project = { id: number; name: string; description: string | null; role: string };

export default function Index({ projects }: { projects: Project[] }) {
    return (
        <Layout>
            <div className="mb-4 flex items-center justify-between">
                <h1 className="text-2xl font-bold">プロジェクト一覧</h1>
                <Link href="/projects/create" data-testid="project-create" className={linkButtonClass}>
                    プロジェクトを作成
                </Link>
            </div>
            <div data-testid="project-list">
                {projects.length === 0 && <EmptyState>プロジェクトがありません。「プロジェクトを作成」から作成してください。</EmptyState>}
                <ul className="flex flex-col gap-2">
                    {projects.map((p) => (
                        <li key={p.id} data-testid="project-item" data-id={p.id} className="rounded border p-3">
                            <Link href={`/projects/${p.id}`} className="font-semibold underline">
                                {p.name}
                            </Link>
                            <span className="ml-3 text-sm text-slate-600">{p.role === 'Owner' ? 'オーナー' : 'メンバー'}</span>
                            {p.description && <p className="text-sm text-slate-600">{p.description}</p>}
                        </li>
                    ))}
                </ul>
            </div>
        </Layout>
    );
}
