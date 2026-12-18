import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ruleset = JSON.parse(readFileSync("docs/security/main-promotion-ruleset.json", "utf8"));
const workflow = (filename: string) => readFileSync(`.github/workflows/${filename}.yml`, "utf8");

test("the main ruleset requires a PR and strict GitHub Actions checks for a single maintainer", () => {
  assert.equal(ruleset.target, "branch");
  assert.equal(ruleset.enforcement, "active");
  assert.deepEqual(ruleset.bypass_actors, []);
  assert.deepEqual(ruleset.conditions.ref_name, { include: ["refs/heads/main"], exclude: [] });
  assert.ok(ruleset.rules.some(({ type }: { type: string }) => type === "deletion"));
  assert.ok(ruleset.rules.some(({ type }: { type: string }) => type === "non_fast_forward"));

  const review = ruleset.rules.find(({ type }: { type: string }) => type === "pull_request");
  assert.ok(review, "main requires a pull request");
  assert.equal(review.parameters.required_approving_review_count, 0);
  assert.equal(review.parameters.require_code_owner_review, false);
  assert.equal(review.parameters.require_last_push_approval, false);
  assert.equal(review.parameters.dismiss_stale_reviews_on_push, true);

  const checks = ruleset.rules.find(({ type }: { type: string }) => type === "required_status_checks");
  assert.deepEqual(checks?.parameters, {
    strict_required_status_checks_policy: true,
    required_status_checks: [{ context: "Run DROPi test suites", integration_id: 15368 }],
  });
});

test("the required check runs the full suite on PRs to main regardless of changed paths", () => {
  const baseline = workflow("validate-test-baseline-pr");
  assert.match(baseline, /^on:\n  pull_request:\n    branches:\n      - main\n\n/m);
  assert.match(baseline, /^jobs:\n  test:\n    name: Run DROPi test suites\n/m);
  assert.doesNotMatch(baseline, /^\s+(?:if|continue-on-error):/m);
  assert.match(baseline, /^\s+- run: pnpm test\s*$/m);
});

test("the two Privacy workflows emit distinct checks and keep their global PR triggers", () => {
  const checks = [
    ["validate-privacy-controls-pr", "DROPi Privacy controls"],
    ["validate-privacy-rights-reporting-pr", "DROPi Privacy rights reporting"],
  ] as const;
  for (const [file, name] of checks) {
    const source = workflow(file);
    assert.match(source, /^on:\n  pull_request:\n\n/m);
    assert.ok(source.includes(`    name: ${name}\n`));
  }
});
