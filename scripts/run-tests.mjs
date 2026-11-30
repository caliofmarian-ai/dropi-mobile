import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
const nodeTests = [];
const vitestTests = [];

for (const entry of readdirSync("tests", { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) continue;

  const file = join(entry.parentPath ?? entry.path, entry.name);
  const source = readFileSync(file, "utf8");
  const runner = /\b(?:from\s+|import\s+|require\(\s*)["']node:test["']/.test(source)
    ? nodeTests
    : vitestTests;
  runner.push(file);
}

const commands = [
  [vitestTests, [vitest, "run"]],
  [nodeTests, ["--import", "tsx", "--test"]],
];

let failed = false;
for (const [files, command] of commands) {
  if (files.length === 0) continue;
  const result = spawnSync(process.execPath, [...command, ...files.sort()], { stdio: "inherit" });
  if (result.error) console.error(result.error);
  if (result.status !== 0) failed = true;
}
if (vitestTests.length + nodeTests.length === 0) {
  console.error("No DROPi JavaScript or TypeScript test files found in tests/.");
  failed = true;
}
process.exitCode = failed ? 1 : 0;
