import { spawnSync } from "node:child_process";

const phase = process.argv[2];
if (!["1", "2", "3"].includes(phase)) {
  console.error("Usage: npm run test:phase1|test:phase2|test:phase3");
  process.exit(2);
}
const appDir = process.env.APP_DIR;
if (!appDir || !process.env.APP_BASE_URL) {
  console.error("Set APP_DIR and APP_BASE_URL for the running implementation.");
  process.exit(2);
}

const reset = spawnSync("make", ["reset", `PHASE=${phase}`], { cwd: appDir, stdio: "inherit" });
if (reset.error) throw reset.error;
if (reset.status !== 0) process.exit(reset.status ?? 1);

const suite = spawnSync("npx", ["playwright", "test", `specs/phase${phase}.spec.ts`], {
  cwd: process.cwd(),
  stdio: "inherit",
  env: process.env,
});
if (suite.error) throw suite.error;
process.exit(suite.status ?? 1);
