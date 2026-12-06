export type User = { id: string; name: string; email: string }

export type SharedProps = {
  auth: { user: User | null }
  errors: Record<string, string>
}

export type ProjectInfo = {
  id: string
  name: string
  description: string | null
  owner_name: string
  role: 'owner' | 'member'
  created_at: string
  updated_at: string
}

export type IssueItem = {
  id: string
  title: string
  description: string | null
  status: 'Open' | 'Closed'
  author_name: string | null
  assignee_id: string | null
  assignee_name: string | null
  labels: LabelItem[]
  created_at: string
  updated_at: string
}

export const roleLabel = (role: string) => (role === 'owner' ? 'オーナー' : 'メンバー')

export type Participant = { id: string; name: string; role: 'owner' | 'member' }

export type CommentItem = { id: string; author_name: string | null; body: string; created_at: string }

export type Pagination = { page: number; per_page: number; total: number; total_pages: number }

export type LabelItem = { id: string; name: string; color: string | null; color_hex: string | null }

export type PaletteColor = { key: string; name: string; hex: string }

export type HistoryItem = {
  id: string
  from_status: 'Open' | 'Closed'
  to_status: 'Open' | 'Closed'
  changed_by_name: string | null
  changed_at: string
}
