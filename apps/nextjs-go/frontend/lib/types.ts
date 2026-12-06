export type User = { id: string; name: string; email: string };

export type Project = {
  id: string;
  name: string;
  description: string;
  role: "Owner" | "Member";
  ownerName: string;
  createdAt: string;
  updatedAt: string;
};

export type Person = { id: string; name: string; former: boolean };

export type Issue = {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: "Open" | "Closed";
  createdBy: Person;
  assignee: { id: string; name: string } | null;
  labels: Label[];
  createdAt: string;
  updatedAt: string;
};

export type IssuePage = {
  items: Issue[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  q: string;
};

export type Member = { id: string; name: string; email: string; role: "Owner" | "Member"; joinedAt: string };

export type Comment = { id: string; body: string; author: Person; createdAt: string };

export type Label = { id: string; name: string; color: string };

export type StatusHistory = { id: string; from: "Open" | "Closed"; to: "Open" | "Closed"; changedBy: Person; changedAt: string };

export type Notification = {
  id: string;
  kind: string;
  createdAt: string;
  readAt: string | null;
  accessible: boolean;
  projectId: string | null;
  projectName: string | null;
  issueId: string | null;
  issueTitle: string | null;
  commentBy: string | null;
  commentExcerpt: string | null;
};
