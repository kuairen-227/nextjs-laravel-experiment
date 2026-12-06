import { Head, Link, router } from '@inertiajs/react'
import { useState } from 'react'
import { LabelChip } from '../Labels/Index'

type Project = { id: string; name: string; description: string; ownerName: string; roleLabel: string; isOwner: boolean }
type Label = { id: string; name: string; hex: string }
type Issue = { id: string; title: string; status: string; creatorName: string; assigneeName: string; updatedAt: string; labels: Label[] }
type Filters = { status: string; assignee: string; unassigned: boolean; label: string }
type Member = { id: string; name: string }
type Pagination = { page: number; perPage: number; total: number; totalPages: number }

export default function Show({ project, issues, query, pagination, filters, members, labels }: { project: Project; issues: Issue[]; query: string; pagination: Pagination; filters: Filters; members: Member[]; labels: Label[] }) {
  const [q, setQ] = useState(query)
  const [status, setStatus] = useState(filters.status)
  const [assignee, setAssignee] = useState(filters.assignee)
  const [unassigned, setUnassigned] = useState(filters.unassigned)
  const [label, setLabel] = useState(filters.label)

  // Applied (server-side) conditions are what pagination keeps.
  const applied = { q: query, status: filters.status, assignee: filters.assignee, unassigned: filters.unassigned, label: filters.label }
  const visit = (page: number, c: typeof applied) => {
    const params: Record<string, string | number> = {}
    if (c.q.trim()) params.q = c.q.trim()
    if (c.status) params.status = c.status
    if (c.unassigned) params.unassigned = '1'
    else if (c.assignee) params.assignee = c.assignee
    if (c.label) params.label = c.label
    if (page > 1) params.page = page
    router.get(`/projects/${project.id}`, params, { preserveState: true, preserveScroll: true })
  }
  const apply = () => visit(1, { q, status, assignee, unassigned, label })
  const clear = () => {
    setQ(''); setStatus(''); setAssignee(''); setUnassigned(false); setLabel('')
    visit(1, { q: '', status: '', assignee: '', unassigned: false, label: '' })
  }
  const go = (page: number) => visit(page, applied)
  const searching = query !== '' || filters.status !== '' || filters.assignee !== '' || filters.unassigned || filters.label !== ''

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
          <Link href={`/projects/${project.id}/labels`} className="btn secondary" data-testid="label-manage">ラベル管理</Link>
          {project.isOwner && <Link href={`/projects/${project.id}/edit`} className="btn secondary" data-testid="project-edit">プロジェクトを編集</Link>}
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Issue一覧</h2>
        <Link href={`/projects/${project.id}/issues/new`} className="btn" data-testid="issue-create">Issueを作成</Link>
      </div>
      <form role="search" className="card" onSubmit={(e) => { e.preventDefault(); apply() }}>
        <div className="row" style={{ marginTop: 0 }}>
          <label htmlFor="issue-search" style={{ margin: 0 }}>キーワード検索</label>
          <input id="issue-search" type="search" style={{ width: 'auto', flex: 1 }} data-testid="issue-search" placeholder="タイトル・説明" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" data-testid="issue-search-submit">検索</button>
        </div>
        <div className="filters">
          <div>
            <label htmlFor="filter-status">状態</label>
            <select id="filter-status" data-testid="filter-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">すべて</option>
              <option value="Open">Open</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-assignee">担当者</label>
            <select id="filter-assignee" data-testid="filter-assignee" value={assignee} disabled={unassigned} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">すべて</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <label className="check" htmlFor="filter-unassigned">
              <input id="filter-unassigned" type="checkbox" data-testid="filter-unassigned" checked={unassigned} onChange={(e) => setUnassigned(e.target.checked)} />
              担当者なし
            </label>
          </div>
          <div>
            <label htmlFor="filter-label">ラベル</label>
            <select id="filter-label" data-testid="filter-label" value={label} onChange={(e) => setLabel(e.target.value)}>
              <option value="">すべて</option>
              {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
        </div>
        <div className="row">
          <button type="submit" data-testid="filter-apply">絞り込む</button>
          <button type="button" className="secondary" data-testid="filter-clear" onClick={clear}>条件をクリア</button>
        </div>
      </form>
      {issues.length === 0 ? (
        <div className="empty" data-testid="empty-state">
          {searching ? (
            <p>条件に一致するIssueはありません。条件を変更するか、クリアしてください。</p>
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
                <div>{i.labels.map((l) => <LabelChip key={l.id} label={l} />)}</div>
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
        <button type="button" className="secondary" data-testid="issue-page-previous" disabled={pagination.page <= 1} onClick={() => go(pagination.page - 1)}>前へ</button>
        <span data-testid="issue-page-info">{pagination.page} / {pagination.totalPages} ページ（全{pagination.total}件）</span>
        <button type="button" className="secondary" data-testid="issue-page-next" disabled={pagination.page >= pagination.totalPages} onClick={() => go(pagination.page + 1)}>次へ</button>
      </nav>
    </div>
  )
}
