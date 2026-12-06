export type Role = 'owner' | 'member';
export type IssueStatus = 'Open' | 'Closed';

export type UserRef = { id: number; name: string };

export type Project = {
    id: number;
    name: string;
    description: string | null;
    owner: UserRef | null;
    role: Role;
};

export type Issue = {
    id: number;
    title: string;
    description: string | null;
    status: IssueStatus;
    created_by: { name: string; former: boolean };
    assignee: UserRef | null;
    created_at: string;
    updated_at: string;
};

export const roleLabel: Record<Role, string> = { owner: 'オーナー', member: 'メンバー' };

export type Comment = {
    id: number;
    body: string;
    author: { name: string; former: boolean };
    created_at: string;
};

export type Paged<T> = { items: T[]; current_page: number; last_page: number; total: number };
