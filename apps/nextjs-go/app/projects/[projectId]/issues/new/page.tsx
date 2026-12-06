"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api } from "../../../../lib/api";
import type { Issue, Member, Project } from "../../../../lib/types";
import { useResource } from "../../../../lib/useResource";
import { IssueForm } from "../../../../components/IssueForm";
import { Protected } from "../../../../components/Session";
import { Loading, NotFoundView } from "../../../../components/ui";

export default function NewIssuePage() {
  return (
    <Protected>
      <NewIssue />
    </Protected>
  );
}

function NewIssue() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const { data, notFound, loading } = useResource<{ project: Project; members: Member[] }>(`/api/projects/${projectId}/members`);
  if (notFound) return <NotFoundView />;
  if (loading || !data) return <Loading />;
  return (
    <div>
      <p>
        <Link href={`/projects/${projectId}`}>← {data.project.name}</Link>
      </p>
      <h1>Issueを作成</h1>
      <IssueForm
        initial={{ title: "", description: "", status: "Open", assigneeId: "" }}
        members={data.members}
        onCancel={() => router.push(`/projects/${projectId}`)}
        onSubmit={async (v) => {
          const r = await api<{ issue: Issue }>(`/api/projects/${projectId}/issues`, { method: "POST", body: v });
          router.push(`/projects/${projectId}/issues/${r.issue.id}`);
        }}
      />
    </div>
  );
}
