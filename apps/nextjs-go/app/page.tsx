"use client";

import { Suspense } from "react";
import { AuthForms } from "./components/AuthForms";
import { ProjectList } from "./components/ProjectList";
import { useSession } from "./components/Session";
import { Loading } from "./components/ui";

export default function Home() {
  const { user, loading } = useSession();
  // セッション確認中は未ログインとして入口フォームを先に描画する（確認後に差し替わる）。
  void loading;
  if (!user)
    return (
      <Suspense fallback={<Loading />}>
        <AuthForms />
      </Suspense>
    );
  return <ProjectList />;
}
