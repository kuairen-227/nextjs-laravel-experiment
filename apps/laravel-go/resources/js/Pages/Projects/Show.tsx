import { Head, Link, router } from '@inertiajs/react'
import { useState } from 'react'

type Project = { id: string; name: string; description: string; ownerName: string; roleLabel: string; isOwner: boolean }
type Issue = { id: string; title: string; status: string; creatorName: string; assigneeName: string; updatedAt: string }
type Pagination = { page: number; perPage: number; total: number; totalPages: number }

export default function Show({ project, issues, query, pagination }: { project: Project; issues: Issue[]; query: string; pagination: Pagination }) {
  const [q, setQ] = useState(query)
  const go = (page: number, term: string) => {
    const params: Record<string, string | number> = {}
    if (term.trim()) params.q = term.trim()
    if (page > 1) params.page = page
    router.get(`/projects/${project.id}`, params, { preserveState: true, preserveScroll: true })
  }
  const searching = query !== ''

  return (
    <div>
      <Head title={project.name} />
      <div className="card">
        <h1 data-testid="project-title">{project.name}</h1>
        {project.description && <p className="pre">{project.description}</p>}
        <p className="muted">
          オーナー: <span data-testid="project-owner">{project.ownerName}</span> ／ あなたの役割: {project.roleLabel}
        </p>
        <div className="row">
          <Link href={`/projects/${project.id}/members`} className="btn secondary" data-testid="member-manage">メンバー管理</Link>
          {project.isOwner && <Link href={`/projects/${project.id}/edit`} className="btn secondary" data-testid="project-edit">プロジェクトを編集</Link>}
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Issue一覧</h2>
        <Link href={`/projects/${project.id}/issues/new`} className="btn" data-testid="issue-create">Issueを作成</Link>
      </div>
      <form role="search" className="row" onSubmit={(e) => { e.preventDefault(); go(1, q) }}>
        <label htmlFor="issue-search" style={{ margin: 0 }}>キーワード検索</label>
        <input id="issue-search" type="search" style={{ width: 'auto', flex: 1 }} data-testid="issue-search" placeholder="タイトル・説明" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" data-testid="issue-search-submit">検索</button>
      </form>
      {issues.length === 0 ? (
        <div className="empty" data-testid="empty-state">
          {searching ? (
            <p>「{query}」に一致するIssueはありません。キーワードを変えて検索してください。</p>
          ) : (
            <>
              <p>Issueはまだありません。</p>
              <p>「Issueを作成」から最初のIssueを登録しましょう。</p>
            </>
          )}
        </div>
      ) : (
        <ul className="items" data-testid="issue-list">
          {issues.map((i) => (
            <li key={i.id} data-testid="issue-item" data-id={i.id}>
              <div>
                <Link href={`/projects/${project.id}/issues/${i.id}`}><strong>{i.title}</strong></Link>
                <div className="muted">
                  作成者: {i.creatorName} ／ 担当者: {i.assigneeName || '未割当'} ／ 更新: {i.updatedAt}
                </div>
              </div>
              <span className={`badge ${i.status}`} data-testid="issue-item-status">{i.status}</span>
            </li>
          ))}
        </ul>
      )}
      <nav className="row" aria-label="ページ移動" data-testid="issue-pagination" style={{ justifyContent: 'center' }}>
        <button type="button" className="secondary" data-testid="issue-page-previous" disabled={pagination.page <= 1} onClick={() => go(pagination.page - 1, query)}>前へ</button>
        <span data-testid="issue-page-info">{pagination.page} / {pagination.totalPages} ページ（全{pagination.total}件）</span>
        <button type="button" className="secondary" data-testid="issue-page-next" disabled={pagination.page >= pagination.totalPages} onClick={() => go(pagination.page + 1, query)}>次へ</button>
      </nav>
    </div>
  )
}
