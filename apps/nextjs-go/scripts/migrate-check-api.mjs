// Phase 2 から移行した既存DB上で Phase 3 機能を確認する（migrate-check.sh から呼ぶ）。
import assert from "node:assert/strict";

const BASE = process.env.APP_BASE_URL ?? "http://127.0.0.1:8103";

async function session(email) {
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "issue-tracker" },
    body: JSON.stringify({ email, password: "DemoPass123!" }),
  });
  assert.equal(r.status, 200, `login ${email}`);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (method, path, body) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { "X-Requested-With": "issue-tracker", Cookie: cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}

const alice = await session("alice@example.test");
const bob = await session("bob@example.test");

// 既存Issue・コメントが読める
const list = await alice("GET", "/api/projects/project-main/issues");
assert.equal(list.body.total, 25);
const detail = await alice("GET", "/api/projects/project-main/issues/issue-001");
assert.equal(detail.body.comments.length, 2);
assert.equal(detail.body.history.length, 0, "既存Issueに履歴が遡及生成されていない");
assert.equal(detail.body.issue.assignee.name, "Bob");
console.log("   既存データ参照OK: issues=25, issue-001 comments=2, 担当者=Bob, 履歴=0");

// ラベル作成・付与・複合検索
const lab = await alice("POST", "/api/projects/project-main/labels", { name: "移行確認", color: "#1d76db" });
assert.equal(lab.status, 201);
const labelId = lab.body.labels[0].id;
assert.equal((await alice("PUT", "/api/projects/project-main/issues/issue-001/labels", { labelIds: [labelId] })).status, 200);
const filtered = await alice("GET", `/api/projects/project-main/issues?label=${labelId}&status=Open&assignee=bob`);
assert.equal(filtered.body.total, 1);
console.log("   ラベル作成・付与・複合検索OK");

// 状態履歴（今回の変更だけが記録される）
assert.equal((await alice("PATCH", "/api/projects/project-main/issues/issue-001", { status: "Closed" })).status, 200);
const after = await alice("GET", "/api/projects/project-main/issues/issue-001");
assert.equal(after.body.history.length, 1);
assert.equal(`${after.body.history[0].from}→${after.body.history[0].to}`, "Open→Closed");
console.log("   状態履歴OK: 今回の変更のみ1件 (Open→Closed)");

// 通知（担当者bobへ。aliceのコメント）
assert.equal((await alice("POST", "/api/projects/project-main/issues/issue-001/comments", { body: "移行後のコメント" })).status, 201);
const notes = await bob("GET", "/api/notifications");
assert.equal(notes.body.notifications.length, 1);
assert.equal((await bob("POST", `/api/notifications/${notes.body.notifications[0].id}/read`)).status, 200);
assert.equal((await alice("GET", "/api/notifications")).body.notifications.length, 0);
console.log("   通知OK: bobに1件、既読化、aliceには通知なし");
