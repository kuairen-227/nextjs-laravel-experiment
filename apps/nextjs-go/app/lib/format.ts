const pad = (n: number) => String(n).padStart(2, "0");

/** UTC ISO string → JST `YYYY-MM-DD HH:mm` */
export function fmtJst(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export const roleLabel = (r: "owner" | "member") => (r === "owner" ? "オーナー" : "メンバー");
