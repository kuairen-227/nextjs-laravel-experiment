export type User = { id: string; name: string; email: string };

export type Project = {
  id: string;
  name: string;
  description: string;
  role: "owner" | "member";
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
  author: Person;
  assignee: Person | null;
  labels: Label[];
  createdAt: string;
  updatedAt: string;
};

export type Member = {
  userId: string;
  name: string;
  email?: string;
  role: "owner" | "member";
  joinedAt: string;
};

export type Comment = {
  id: string;
  issueId: string;
  author: Person;
  body: string;
  createdAt: string;
};

export type Label = { id: string; name: string; color: string; createdAt: string };

export type StatusChange = {
  id: string;
  from: "Open" | "Closed";
  to: "Open" | "Closed";
  changedBy: Person;
  changedAt: string;
};

export type Notification = {
  id: string;
  kind: string;
  read: boolean;
  createdAt: string;
  projectId: string;
  issueId: string;
  projectName: string | null;
  issueTitle: string | null;
};

/** 合意済み固定パレット（順序・値固定） */
export const LABEL_COLORS: { value: string; name: string }[] = [
  { value: "#d73a4a", name: "赤" },
  { value: "#e99695", name: "桃" },
  { value: "#fbca04", name: "黄" },
  { value: "#0e8a16", name: "緑" },
  { value: "#1d76db", name: "青" },
  { value: "#5319e7", name: "紫" },
  { value: "#6a737d", name: "灰" },
  { value: "#c5def5", name: "水色" },
];
