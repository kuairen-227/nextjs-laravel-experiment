import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const phase = process.argv[2];
if (!["1", "2", "3"].includes(phase)) {
  console.error("Usage: npm run test:phase1|test:phase2|test:phase3");
  process.exit(2);
}

const appDir = process.env.APP_DIR;
if (!appDir) {
  console.error("Set APP_DIR to the checked-out implementation's app directory.");
  process.exit(2);
}
if (!process.env.APP_BASE_URL) {
  console.error("Set APP_BASE_URL to the running app's base URL.");
  process.exit(2);
}

const root = path.dirname(fileURLToPath(import.meta.url));
const reset = spawnSync("make", ["reset", `PHASE=${phase}`], {
  cwd: appDir,
  stdio: "inherit",
});
if (reset.error) throw reset.error;
if (reset.status !== 0) process.exit(reset.status ?? 1);

const suite = spawnSync(
  process.execPath,
  [path.join(root, "node_modules", "@playwright", "test", "cli.js"), "test", `specs/phase${phase}.spec.ts`],
  { cwd: root, stdio: "inherit", env: process.env },
);
if (suite.error) throw suite.error;
process.exit(suite.status ?? 1);
