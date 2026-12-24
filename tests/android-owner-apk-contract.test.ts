import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const workflow = readFileSync(
  resolve(process.cwd(), ".github/workflows/build-android-apk-github.yml"),
  "utf8",
);

const packageJson = JSON.parse(
  readFileSync(resolve(process.cwd(), "package.json"), "utf8"),
) as {
  dependencies?: Record<string, string>;
};

test("owner Android artifact is a standalone release APK", () => {
  assert.match(workflow, /assembleRelease/);
  assert.doesNotMatch(workflow, /assembleDebug/);
  assert.match(workflow, /outputs\/apk\/release/);
  assert.match(workflow, /dropi-standalone-owner-apk/);
});

test("owner Android artifact mechanically proves that the JS bundle is embedded", () => {
  assert.match(workflow, /assets\/index\.android\.bundle/);
  assert.match(workflow, /must not be delivered to the Project Owner/);
});

test("the owner APK producer only builds the requested main revision", () => {
  assert.match(workflow, /^on:\s*\n  workflow_dispatch:/m);
  assert.match(workflow, /^  build:\s*\n    name: Build standalone Android APK\s*\n    if: github\.ref == 'refs\/heads\/main'/m);
  const refCheck = workflow.indexOf('test "$GITHUB_REF" = refs/heads/main');
  const sourceCheck = workflow.indexOf('test "$(git rev-parse HEAD)" = "$GITHUB_SHA"');
  const approvalCheck = workflow.indexOf('"$EXPECTED_SHA" != "$GITHUB_SHA"');
  const capacityCheck = workflow.indexOf("Check capacity for APK and emulator artifacts");
  const install = workflow.indexOf("pnpm install --frozen-lockfile");
  assert.ok(refCheck >= 0 && sourceCheck > refCheck && approvalCheck > sourceCheck);
  assert.ok(capacityCheck > approvalCheck && install > capacityCheck);
  assert.match(workflow, /workflow_dispatch:\s+inputs:\s+expected_sha:[\s\S]+?required: false\s+type: string/);
  assert.match(workflow, /EXPECTED_SHA: \$\{\{ inputs\.expected_sha \}\}/);

  const step = workflow.match(/Verify the requested source revision[\s\S]*?\n        run: \|\n([\s\S]+?)\n      - name:/)?.[1];
  assert.ok(step);
  const source = "a".repeat(40);
  const other = "b".repeat(40);
  const verify = (overrides: Record<string, string> = {}) => spawnSync(
    "bash", ["-e", "-u", "-c", 'git() { printf "%s\\n" "$CHECKOUT_SHA"; }\n' + step],
    {
      env: {
        ...process.env,
        GITHUB_REF: "refs/heads/main",
        GITHUB_SHA: source,
        CHECKOUT_SHA: source,
        EXPECTED_SHA: source,
        ...overrides,
      },
      encoding: "utf8",
    },
  );
  assert.equal(verify().status, 0);
  assert.equal(verify({ EXPECTED_SHA: "" }).status, 0);
  assert.equal(verify({ GITHUB_REF: "refs/heads/topic" }).status, 1);
  assert.equal(verify({ CHECKOUT_SHA: other }).status, 1);
  const moved = verify({ GITHUB_SHA: other, CHECKOUT_SHA: other });
  assert.equal(moved.status, 1, moved.stderr);
  assert.match(moved.stdout, /main changed after the APK revision was approved/);
  const abbreviated = verify({ EXPECTED_SHA: source.slice(0, 7) });
  assert.equal(abbreviated.status, 1, abbreviated.stderr);
  assert.match(abbreviated.stdout, /Use the full 40-character main commit SHA/);
});

test("the verified owner APK runs both emulator profiles after the producer succeeds", () => {
  const smoke = readFileSync(resolve(process.cwd(), ".github/workflows/test-android-owner-apk.yml"), "utf8");
  assert.match(smoke, /workflow_run:\s+workflows: \['GitHub Build — Android APK \(standalone owner test\)'\]\s+types: \[completed\]\s+branches: \[main\]/);
  assert.match(smoke, /github\.event\.workflow_run\.conclusion == 'success'/);
  assert.match(smoke, /github\.event_name == 'workflow_run' && '\["android-11","android-16-16k"\]'/);
  assert.match(smoke, /APK_RUN_ID: \$\{\{ inputs\.apk_run_id \|\| github\.event\.workflow_run\.id \}\}/);
  assert.match(smoke, /if: always\(\) && matrix\.runtime == 'android-11' && github\.event_name != 'pull_request'\s+uses: actions\/upload-artifact@/);
});

test("owner APK workflow rejects missing or ambiguous release output", () => {
  const step = workflow.match(/id: locate_apk\n\s+shell: bash\n\s+run: \|\n([\s\S]+?)\n      - name:/)?.[1];
  assert.ok(step);
  const folder = mkdtempSync(resolve(tmpdir(), "dropi-apk-output-"));
  const output = resolve(folder, "output");
  const release = "android/app/build/outputs/apk/release";
  const locate = () => spawnSync("bash", ["-e", "-u", "-c", step], {
    cwd: folder, env: { ...process.env, GITHUB_OUTPUT: output }, encoding: "utf8",
  });
  try {
    mkdirSync(resolve(folder, release, "nested"), { recursive: true });
    const missing = locate();
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stdout, /expected one standalone release APK, found 0/);
    writeFileSync(resolve(folder, release, "app-release.apk"), "fixture");
    const single = locate();
    assert.equal(single.status, 0, single.stderr);
    assert.equal(readFileSync(output, "utf8"), `apk_path=${release}/app-release.apk\n`);
    writeFileSync(resolve(folder, release, "nested", "second.apk"), "fixture");
    const ambiguous = locate();
    assert.equal(ambiguous.status, 1, ambiguous.stderr);
    assert.match(ambiguous.stdout, /expected one standalone release APK, found 2/);
    assert.equal(readFileSync(output, "utf8"), `apk_path=${release}/app-release.apk\n`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("owner APK workflow reports the checksum of the uploaded APK path", () => {
  assert.match(workflow, /Upload standalone owner APK artifact[\s\S]*?path: \$\{\{ steps\.locate_apk\.outputs\.apk_path \}\}\s+if-no-files-found: error[\s\S]*?Record owner APK checksum/);
  assert.match(workflow, /Record owner APK checksum[\s\S]*?APK_PATH: \$\{\{ steps\.locate_apk\.outputs\.apk_path \}\}[\s\S]*?sha256sum -- "\$APK_PATH"[\s\S]*?APK SHA-256[\s\S]*?GITHUB_STEP_SUMMARY/);
});

test("owner APK checksum summary requires the exact upload URL and archive digest", () => {
  assert.match(workflow, /Upload standalone owner APK artifact\n\s+id: upload_apk/);
  assert.match(workflow, /ARCHIVE_SHA256: \$\{\{ steps\.upload_apk\.outputs\.artifact-digest \}\}/);
  const step = workflow.match(/Record owner APK checksum and archive[\s\S]*?\n        run: \|\n([\s\S]+?)(?=\n      - name:|$)/)?.[1];
  assert.ok(step);
  const folder = mkdtempSync(resolve(tmpdir(), "dropi-apk-receipt-"));
  const summary = resolve(folder, "summary");
  const artifactUrl = "https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/23/artifacts/42";
  const revision = "a".repeat(40);
  const digest = "b".repeat(64);
  const record = (overrides: Record<string, string> = {}) => spawnSync("bash", ["-e", "-u", "-c", step], {
    cwd: folder,
    env: {
      ...process.env,
      APK_PATH: "app-release.apk",
      ARTIFACT_ID: "42",
      ARTIFACT_URL: artifactUrl,
      ARCHIVE_SHA256: digest,
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_REPOSITORY: "caliofmarian-ai/dropi-mobile",
      GITHUB_RUN_ID: "23",
      GITHUB_SHA: revision,
      GITHUB_STEP_SUMMARY: summary,
      ...overrides,
    },
    encoding: "utf8",
  });

  try {
    writeFileSync(resolve(folder, "app-release.apk"), "fixture");
    const missing = record({ ARCHIVE_SHA256: "" });
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stdout, /expected an artifact ID and archive SHA-256/);
    const wrongUrl = record({ ARTIFACT_URL: artifactUrl.replace("/runs/23/", "/runs/99/") });
    assert.equal(wrongUrl.status, 1, wrongUrl.stderr);
    assert.match(wrongUrl.stdout, /does not match the current build artifact/);
    assert.throws(() => readFileSync(summary), { code: "ENOENT" });

    const valid = record();
    assert.equal(valid.status, 0, valid.stderr);
    const output = readFileSync(summary, "utf8");
    assert.ok(output.includes("[artifact 42](" + artifactUrl + ")"));
    assert.ok(output.includes("Embedded revision: \x60" + revision + "\x60"));
    assert.ok(output.includes("Archive SHA-256: \x60" + digest + "\x60"));
    assert.match(output, /APK SHA-256: \x60[a-f0-9]{64}\x60/);
    assert.ok(!output.includes("APK SHA-256: \x60" + digest + "\x60"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("owner Android artifact cannot target a local development API", () => {
  assert.match(workflow, /localhost\|127\\\.0\\\.0\\\.1/);
  assert.match(workflow, /EXPO_PUBLIC_API_BASE_URL/);
  assert.match(workflow, /must use HTTPS/);
});

test("Expo SDK 54 / React Native 0.81 runtime keeps React renderer-compatible", () => {
  const deps = packageJson.dependencies ?? {};
  assert.match(deps.expo ?? "", /^~54\./, "this guard targets the Expo SDK 54 runtime family");
  assert.match(
    deps["react-native"] ?? "",
    /^0\.81\./,
    "this guard targets the React Native 0.81 runtime family",
  );
  assert.equal(
    deps.react,
    "19.1.0",
    "React Native 0.81 uses the React 19.1.0 renderer; a different React runtime causes an incompatible React versions red screen",
  );
  assert.equal(
    deps["react-dom"],
    deps.react,
    "react-dom must stay aligned with the React runtime version",
  );
});

test("owner APK workflow checks the paginated artifact inventory before dependency installation", () => {
  assert.match(workflow, /permissions:\s+actions: read\s+contents: read/);
  const guard = workflow.indexOf("node scripts/qa/check-android-artifact-capacity.mjs");
  const install = workflow.indexOf("pnpm install --frozen-lockfile");
  assert.ok(guard >= 0 && install > guard);
  assert.match(workflow, /gh api --paginate --slurp "repos\/\$GITHUB_REPOSITORY\/actions\/artifacts\?per_page=100"/);
});

function checkCapacity(pages: unknown, ...extra: string[]) {
  return spawnSync(process.execPath, ["scripts/qa/check-android-artifact-capacity.mjs", ...extra], {
    cwd: process.cwd(),
    input: JSON.stringify(pages),
    encoding: "utf8",
  });
}

test("APK capacity counts all live pages and the larger observed artifacts", () => {
  const pages = [
    { total_count: 3, artifacts: [
      { id: 1, name: "dropi-standalone-owner-apk", size_in_bytes: 70_000_000, expired: false },
      { id: 2, name: "old-owner-build", size_in_bytes: 2_500_000_000, expired: true },
    ] },
    { total_count: 3, artifacts: [
      { id: 3, name: "android-owner-apk-emulator-evidence", size_in_bytes: 5_000_000, expired: false },
    ] },
  ];
  const result = checkCapacity(pages);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Repository artifacts: 75000000 bytes/);
  assert.match(result.stdout, /APK and emulator reserve: 75000000 bytes/);
});

test("owner APK upload rechecks fresh inventory and reserves the actual file plus emulator evidence", () => {
  const capacityCheck = 'node scripts/qa/check-android-artifact-capacity.mjs owner-apk "$archive_payload_bytes"';
  assert.ok(workflow.indexOf(capacityCheck) > workflow.indexOf("Verify the embedded app revision before upload"));
  assert.ok(workflow.indexOf(capacityCheck) < workflow.indexOf("Upload standalone owner APK artifact"));
  assert.match(workflow, /archive_payload_bytes=\$\(gzip -6 -c -- "\$APK_PATH" \| wc -c\)/);
  assert.equal(workflow.match(/gh api --paginate --slurp /g)?.length, 2);

  const artifacts = [
    { id: 1, name: "dropi-standalone-owner-apk", size_in_bytes: 50_000_000, expired: false },
    { id: 2, name: "android-owner-apk-emulator-evidence", size_in_bytes: 2_000_000, expired: false },
    { id: 3, name: "other", size_in_bytes: 2_035_000_000, expired: false },
  ];
  const inventory = [{ total_count: artifacts.length, artifacts }];
  assert.equal(checkCapacity(inventory).status, 0);
  const larger = checkCapacity(inventory, "owner-apk", "60000000");
  assert.equal(larger.status, 1, larger.stderr);
  assert.match(larger.stdout, /APK and emulator reserve: 63048576 bytes/);
  assert.match(larger.stderr, /APK upload deferred/);
  assert.match(larger.stderr, /Additional capacity needed at the current build reserve: 2564928 bytes/);
  assert.equal(checkCapacity(inventory, "owner-apk", "50000000").status, 0);
  assert.match(checkCapacity(inventory, "owner-apk", "0").stderr, /Could not verify the APK delivery size/);
});

test("APK capacity reserves space when comparable artifacts have expired", () => {
  const current = { id: 1, name: "another-artifact", size_in_bytes: 2_093_027_124, expired: false };
  const page = { total_count: 1, artifacts: [current] };
  assert.equal(checkCapacity([page]).status, 0);
  const over = checkCapacity([{ ...page, artifacts: [{ ...current, size_in_bytes: current.size_in_bytes + 1 }] }]);
  assert.equal(over.status, 1);
  assert.match(over.stderr, /exceeds the repository's 2 GiB ceiling/);
  assert.match(over.stderr, /Additional capacity needed at the current build reserve: 1 bytes/);
  assert.match(over.stderr, /Known future artifact expirations do not establish when/);
});

test("APK capacity projects the first retry from cumulative future expirations", () => {
  const artifact = { name: "artifact", expired: false };
  const artifacts = [
    { ...artifact, id: 1, size_in_bytes: 2_093_027_124 },
    { ...artifact, id: 2, size_in_bytes: 70, expires_at: "2099-12-24T12:53:00Z" },
    { ...artifact, id: 3, size_in_bytes: 30, expires_at: "2099-12-24T12:52:00Z" },
    { ...artifact, id: 4, size_in_bytes: 10, expires_at: "2000-01-01T00:00:00Z" },
    { ...artifact, id: 5, size_in_bytes: 10 },
    { ...artifact, id: 6, size_in_bytes: 20, expires_at: "2099-12-24T12:54:00Z" },
    { ...artifact, id: 7, size_in_bytes: 500, expired: true, expires_at: "2099-12-24T12:51:00Z" },
  ];
  const result = checkCapacity([{ total_count: artifacts.length, artifacts }]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Additional capacity needed at the current build reserve: 140 bytes/);
  assert.match(result.stderr, /Known future artifact expirations do not establish when/);

  artifacts[5].size_in_bytes += 50;
  artifacts[0].size_in_bytes -= 70;
  const retry = checkCapacity([{ total_count: artifacts.length, artifacts }]);
  assert.equal(retry.status, 1, retry.stderr);
  assert.match(retry.stderr, /Additional capacity needed at the current build reserve: 120 bytes/);
  assert.match(retry.stderr, /could make room after 2099-12-24T12:54:00\.000Z/);
  assert.match(retry.stderr, /Recheck live inventory and account allowance/);
});

test("APK capacity rejects a partial inventory or duplicate paginated artifact", () => {
  const artifact = { id: 1, name: "artifact", size_in_bytes: 500, expired: false };
  const page = { total_count: 2, artifacts: [artifact] };
  for (const pages of [[], [page], [page, page], [{ total_count: 1, artifacts: [{ ...artifact, size_in_bytes: null }] }]]) {
    const result = checkCapacity(pages);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /artifact inventory/);
  }
});
