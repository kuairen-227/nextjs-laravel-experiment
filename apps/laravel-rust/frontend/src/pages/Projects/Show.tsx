import { Link, router } from '@inertiajs/react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import ConfirmDelete from '../../components/ConfirmDelete'
import { type IssueItem, type Pagination, type ProjectInfo, roleLabel } from '../../types'

type Props = {
  project: ProjectInfo
  can_manage: boolean
  issues: IssueItem[]
  pagination: Pagination
  q: string
}

export default function Show({ project, can_manage, issues, pagination, q }: Props) {
  const [keyword, setKeyword] = useState(q)
  // Sync the box with the server's query only when it changed from outside
  // (back/forward); never overwrite what the user typed while a request ran.
  const lastSubmitted = useRef(q)
  useEffect(() => {
    if (q !== lastSubmitted.current) {
      lastSubmitted.current = q
      setKeyword(q)
    }
  }, [q])
  const base = `/projects/${project.id}`

  function go(params: { q?: string; page?: number }) {
    const query: Record<string, string | number> = {}
    if (params.q) query.q = params.q
    if (params.page && params.page > 1) query.page = params.page
    router.get(base, query, { preserveScroll: true, preserveState: true })
  }

  function search(e: FormEvent) {
    e.preventDefault()
    lastSubmitted.current = keyword.trim()
    go({ q: keyword.trim() })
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

      <form onSubmit={search} role="search" className="search">
        <label>
          キーワード検索（タイトル・説明）
          <input
            type="search"
            name="q"
            data-testid="issue-search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </label>
        <button type="submit" data-testid="issue-search-submit">
          検索
        </button>
      </form>

      {issues.length === 0 ? (
        <div data-testid="empty-state" className="empty">
          {q ? (
            <>
              <p>「{q}」に一致するIssueはありません。</p>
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
              onClick={() => go({ q, page: pagination.page - 1 })}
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
              onClick={() => go({ q, page: pagination.page + 1 })}
            >
              次のページ
            </button>
          </nav>
        </>
      )}
    </section>
  )
}
