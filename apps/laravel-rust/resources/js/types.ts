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
    created_at: string;
    updated_at: string;
};

export const roleLabel: Record<Role, string> = { owner: 'オーナー', member: 'メンバー' };
