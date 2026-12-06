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
