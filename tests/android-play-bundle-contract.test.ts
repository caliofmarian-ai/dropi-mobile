import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
