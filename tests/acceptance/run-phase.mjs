import { spawnSync } from "node:child_process";

const phase = Number(process.argv[2]);
if (![1, 2, 3].includes(phase)) {
  console.error("Usage: npm run test:phase1|test:phase2|test:phase3");
  process.exit(2);
}
const appDir = process.env.APP_DIR;
if (!appDir || !process.env.APP_BASE_URL) {
  console.error("Set APP_DIR and APP_BASE_URL for the running implementation.");
  process.exit(2);
}

for (let currentPhase = 1; currentPhase <= phase; currentPhase += 1) {
  const reset = spawnSync("make", ["reset", `PHASE=${currentPhase}`], { cwd: appDir, stdio: "inherit" });
  if (reset.error) throw reset.error;
  if (reset.status !== 0) process.exit(reset.status ?? 1);

  // そのPhaseのfixture上で、前Phaseまでの受け入れ条件も再実行する。
  const specs = Array.from(
    { length: currentPhase },
    (_, index) => `specs/phase${index + 1}.spec.ts`,
  );
  const suite = spawnSync("npx", ["playwright", "test", ...specs], {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });
  if (suite.error) throw suite.error;
  if (suite.status !== 0) process.exit(suite.status ?? 1);
}
