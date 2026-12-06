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
  createdAt: string;
  updatedAt: string;
};
