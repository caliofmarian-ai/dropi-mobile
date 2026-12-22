import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const workflow = readFileSync(".github/workflows/build-android-play-bundle.yml", "utf8");
const preflightJob = workflow.match(/^  preflight:\n([\s\S]*?)(?=^  build:)/m)?.[1] ?? "";
const buildJob = workflow.match(/^  build:\n([\s\S]*)/m)?.[1] ?? "";
const checker = "node scripts/qa/check-eas-android-release.mjs";

test("main updates and manual preflight requests can only read Expo prerequisites", () => {
  assert.match(workflow, /^  push:\n    branches:\n      - main\n    paths:/m);
  assert.match(workflow, /preflight_only:[\s\S]*?type: boolean/);
  assert.match(preflightJob, /^    if: github\.ref == 'refs\/heads\/main' && \(github\.event_name == 'push' \|\| inputs\.preflight_only\)$/m);
  assert.ok(preflightJob.includes(checker));
  assert.doesNotMatch(preflightJob, /recipient_certificate|eas (?:build|workflow:run)|upload-artifact/);
});

test("signed builds recheck the quota after validating a transfer recipient", () => {
  assert.match(buildJob, /^    if: github\.ref == 'refs\/heads\/main' && github\.event_name == 'workflow_dispatch' && !inputs\.preflight_only$/m);
  assert.match(buildJob, /if \[\[ -z "\$RECIPIENT_CERTIFICATE" \]\]; then/);
  const certificate = buildJob.indexOf("openssl cms -encrypt");
  const preflight = buildJob.indexOf(checker);
  const submission = buildJob.indexOf("eas workflow:run");
  assert.ok(certificate >= 0 && certificate < preflight && preflight < submission);
});

test("the signed bundle checks GitHub storage before using Expo quota and before upload", () => {
  const capacityCheck = "node scripts/qa/check-android-artifact-capacity.mjs play-bundle";
  const preBuild = buildJob.indexOf(capacityCheck);
  const preUpload = buildJob.lastIndexOf(capacityCheck);
  assert.match(workflow, /permissions:\s+actions: read\s+contents: read/);
  assert.ok(preBuild >= 0 && preBuild < buildJob.indexOf("eas workflow:run"));
  assert.ok(preUpload > buildJob.lastIndexOf("openssl cms -encrypt") && preUpload < buildJob.indexOf("uses: actions/upload-artifact"));
  assert.match(buildJob, /gh api --paginate --slurp "repos\/\$GITHUB_REPOSITORY\/actions\/artifacts\?per_page=100"/);
  assert.match(buildJob, /check-android-artifact-capacity\.mjs play-bundle "\$delivery_bytes"/);
  assert.doesNotMatch(preflightJob, /check-android-artifact-capacity/);
});

test("the Play storage check accounts for retained bundles and the measured delivery size", () => {
  const gib = 1024 ** 3;
  const mib = 1024 ** 2;
  const run = (retainedBundle: number, extra: string[] = []) => spawnSync(
    process.execPath,
    ["scripts/qa/check-android-artifact-capacity.mjs", "play-bundle", ...extra],
    {
      input: JSON.stringify([{ total_count: 2, artifacts: [
        { id: 1, name: "unrelated", size_in_bytes: 2 * gib - 116 * mib, expired: false },
        { id: 2, name: "dropi-encrypted-play-bundle", size_in_bytes: retainedBundle, expired: false },
      ] }]),
      encoding: "utf8",
    },
  );
  assert.equal(run(58 * mib).status, 0);
  assert.match(run(59 * mib).stderr, /Play bundle build deferred/);
  assert.match(run(58 * mib, [String(58 * mib)]).stderr, /Play bundle upload deferred/);
  assert.match(run(58 * mib, ["unknown"]).stderr, /Could not verify the Play bundle delivery size/);
});
