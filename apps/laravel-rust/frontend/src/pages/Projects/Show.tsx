import { Link, router } from '@inertiajs/react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import ConfirmDelete from '../../components/ConfirmDelete'
import LabelChips from '../../components/LabelChips'
import {
  type IssueItem,
  type LabelItem,
  type Pagination,
  type Participant,
  type ProjectInfo,
  roleLabel,
} from '../../types'

type Filters = { q: string; status: string; assignee: string; unassigned: boolean; label: string }

type Props = {
  project: ProjectInfo
  can_manage: boolean
  issues: IssueItem[]
  pagination: Pagination
  participants: Participant[]
  labels: LabelItem[]
  filters: Filters
}

// Canonical, key-order independent identity of a filter set (the server and the
// form build their objects in different key orders).
const filterKey = (f: Filters) =>
  [f.q.trim(), f.status, f.unassigned ? '' : f.assignee, f.unassigned ? '1' : '0', f.label].join('\u0000')

const hasFilter = (f: Filters) => !!(f.q || f.status || f.assignee || f.unassigned || f.label)

export default function Show({ project, can_manage, issues, pagination, participants, labels, filters }: Props) {
  const [form, setForm] = useState<Filters>(filters)
  // Sync the controls with the server's query only when it changed from outside
  // (back/forward); never overwrite what the user typed while a request ran.
  const lastSubmitted = useRef(filterKey(filters))
  useEffect(() => {
    const incoming = filterKey(filters)
    if (incoming !== lastSubmitted.current) {
      lastSubmitted.current = incoming
      setForm(filters)
    }
  }, [filters])
  const base = `/projects/${project.id}`

  function go(f: Filters, page = 1) {
    const query: Record<string, string | number> = {}
    if (f.q.trim()) query.q = f.q.trim()
    if (f.status) query.status = f.status
    if (f.unassigned) query.unassigned = '1'
    else if (f.assignee) query.assignee = f.assignee
    if (f.label) query.label = f.label
    if (page > 1) query.page = page
    router.get(base, query, { preserveScroll: true, preserveState: true })
  }

  function apply(e: FormEvent) {
    e.preventDefault()
    const next = { ...form, q: form.q.trim() }
    lastSubmitted.current = filterKey(next)
    go(next)
  }

  function clear() {
    const empty: Filters = { q: '', status: '', assignee: '', unassigned: false, label: '' }
    lastSubmitted.current = filterKey(empty)
    setForm(empty)
    go(empty)
  }

  return (
    <section>
      <h1>{project.name}</h1>
      <p className="muted">
        オーナー: {project.owner_name} ／ あなたの役割: <span className="badge">{roleLabel(project.role)}</span>
      </p>
      {project.description && <p>{project.description}</p>}
      <div className="actions">
        <Link href={`${base}/members`} className="button">
          メンバー{can_manage ? '管理' : '一覧'}
        </Link>
        <Link href={`${base}/labels`} className="button">
          ラベル管理
        </Link>
        {can_manage && (
          <>
            <Link href={`${base}/edit`} className="button" data-testid="project-edit">
              プロジェクトを編集
            </Link>
            <ConfirmDelete
              testPrefix="project"
              label="プロジェクトを削除"
              message="このプロジェクトと、含まれるIssueなどすべてのデータが削除されます。よろしいですか？"
              onConfirm={() => router.delete(base)}
            />
          </>
        )}
      </div>

      <h2>Issue</h2>
      <p>
        <Link href={`${base}/issues/new`} className="button" data-testid="issue-create">
          Issueを作成
        </Link>
      </p>

      <form onSubmit={apply} role="search" className="filters">
        <label>
          キーワード検索（タイトル・説明）
          <input
            type="search"
            name="q"
            data-testid="issue-search"
            value={form.q}
            onChange={(e) => setForm({ ...form, q: e.target.value })}
          />
        </label>
        <button type="submit" data-testid="issue-search-submit">
          検索
        </button>
        <label>
          状態
          <select
            name="status"
            data-testid="filter-status"
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          >
            <option value="">すべて</option>
            <option value="Open">Open</option>
            <option value="Closed">Closed</option>
          </select>
        </label>
        <label>
          担当者
          <select
            name="assignee"
            data-testid="filter-assignee"
            value={form.unassigned ? '' : form.assignee}
            disabled={form.unassigned}
            onChange={(e) => setForm({ ...form, assignee: e.target.value })}
          >
            <option value="">すべて</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          <input
            type="checkbox"
            name="unassigned"
            data-testid="filter-unassigned"
            checked={form.unassigned}
            onChange={(e) => setForm({ ...form, unassigned: e.target.checked })}
          />
          担当者なし
        </label>
        <label>
          ラベル
          <select
            name="label"
            data-testid="filter-label"
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          >
            <option value="">すべて</option>
            {labels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" data-testid="filter-apply">
          絞り込む
        </button>
        <button type="button" data-testid="filter-clear" onClick={clear}>
          条件をクリア
        </button>
      </form>

      {issues.length === 0 ? (
        <div data-testid="empty-state" className="empty">
          {hasFilter(filters) ? (
            <>
              <p>条件に一致するIssueはありません。</p>
              <p>
                <Link href={base}>検索条件をクリア</Link>
              </p>
            </>
          ) : (
            <>
              <p>このプロジェクトにはまだIssueがありません。</p>
              <p>「Issueを作成」から最初のIssueを登録しましょう。</p>
            </>
          )}
        </div>
      ) : (
        <>
          <ul data-testid="issue-list" className="list">
            {issues.map((i) => (
              <li key={i.id} data-testid="issue-item" data-id={i.id}>
                <Link href={`${base}/issues/${i.id}`} className="item-title">
                  {i.title}
                </Link>
                <span className={`badge status-${i.status.toLowerCase()}`}>{i.status}</span>
                <LabelChips labels={i.labels} />
                <span className="muted">担当: {i.assignee_name ?? '未割当'}</span>
                <span className="muted">更新: {i.updated_at}</span>
              </li>
            ))}
          </ul>
          <nav data-testid="issue-pagination" aria-label="ページ移動" className="pagination">
            <button
              type="button"
              data-testid="issue-page-previous"
              disabled={pagination.page <= 1}
              onClick={() => go({ ...filters }, pagination.page - 1)}
            >
              前のページ
            </button>
            <span>
              {pagination.page} / {pagination.total_pages} ページ（全{pagination.total}件）
            </span>
            <button
              type="button"
              data-testid="issue-page-next"
              disabled={pagination.page >= pagination.total_pages}
              onClick={() => go({ ...filters }, pagination.page + 1)}
            >
              次のページ
            </button>
          </nav>
        </>
      )}
    </section>
  )
}
