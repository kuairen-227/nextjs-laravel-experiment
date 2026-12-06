"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DeleteControl } from "@/components/DeleteControl";
import { FormError } from "@/components/FormError";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { ProjectForm } from "@/components/ProjectForm";
import { api, useApi } from "@/lib/api";
import type { Project } from "@/lib/types";

export default function ProjectEditPage() {
  const { pid } = useParams<{ pid: string }>();
  const router = useRouter();
  const { data, error } = useApi<Project>(`/api/projects/${pid}`);

  if (error?.status === 404) return <NotFound />;
  if (error) return <FormError message={error.message} />;
  if (!data) return <Loading />;
  if (data.role !== "Owner") {
    return (
      <div className="card" role="alert">
        <p>プロジェクトの編集・削除はオーナーのみ行えます。</p>
        <Link href={`/projects/${pid}`}>プロジェクトへ戻る</Link>
      </div>
    );
  }

  return (
    <>
      <p className="muted">
        <Link href="/projects">プロジェクト一覧</Link> / <Link href={`/projects/${pid}`}>{data.name}</Link> / 編集
      </p>
      <h1>プロジェクトを編集</h1>
      <ProjectForm
        title="プロジェクト情報"
        initial={{ name: data.name, description: data.description }}
        onCancel={() => router.push(`/projects/${pid}`)}
        onSubmit={async (v) => {
          await api(`/api/projects/${pid}`, { method: "PUT", body: v });
          router.push(`/projects/${pid}`);
        }}
      />
      <h2>プロジェクトの削除</h2>
      <DeleteControl
        prefix="project"
        label="プロジェクトを削除"
        message="このプロジェクトを削除すると、Issueなどの関連データもすべて削除されます。よろしいですか？"
        onDelete={async () => {
          await api(`/api/projects/${pid}`, { method: "DELETE" });
          router.replace("/projects");
        }}
      />
    </>
  );
}
