/** ログイン後の戻り先。同一オリジンの絶対パスのみ許可（オープンリダイレクト対策）。 */
export function safeNext(): string {
  const n = new URLSearchParams(window.location.search).get("next");
  if (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\")) return n;
  return "/projects";
}
