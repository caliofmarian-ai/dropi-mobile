import { readFileSync } from "node:fs";

const storageCeiling = 2 * 1024 ** 3;
const minimumBuildReserve = 54_456_524;
const artifactNames = [
  "dropi-standalone-owner-apk",
  "android-owner-apk-emulator-evidence",
];

function isNonnegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

const pages = JSON.parse(readFileSync(0, "utf8"));
if (!Array.isArray(pages) || pages.length === 0 || pages.some(
  (page) => !page || !isNonnegativeInteger(page.total_count) || !Array.isArray(page.artifacts),
)) {
  throw new Error("Could not verify GitHub artifact inventory.");
}

const artifacts = pages.flatMap((page) => page.artifacts);
if (pages.some((page) => page.total_count !== artifacts.length) || artifacts.some(
  (artifact) => !artifact || !isNonnegativeInteger(artifact.id) ||
    !isNonnegativeInteger(artifact.size_in_bytes) ||
    typeof artifact.expired !== "boolean" || typeof artifact.name !== "string",
) || new Set(artifacts.map((artifact) => artifact.id)).size !== artifacts.length) {
  throw new Error("GitHub artifact inventory is incomplete or changed while it was read.");
}

const liveArtifacts = artifacts.filter((artifact) => !artifact.expired);
const liveBytes = liveArtifacts.reduce((sum, artifact) => sum + artifact.size_in_bytes, 0);
const buildReserve = artifactNames.reduce((sum, name) => {
  const largest = liveArtifacts.reduce((size, artifact) => (
    artifact.name === name ? Math.max(size, artifact.size_in_bytes) : size
  ), 0);
  return sum + largest;
}, 0);

const reservedBytes = Math.max(buildReserve, minimumBuildReserve);
const projectedBytes = liveBytes + reservedBytes;
console.log(`Repository artifacts: ${liveBytes} bytes. APK and emulator reserve: ${reservedBytes} bytes.`);
console.log(`Estimated after build: ${projectedBytes} / ${storageCeiling} bytes.`);
if (projectedBytes > storageCeiling) {
  console.error("APK build deferred: estimated artifact storage exceeds the repository's 2 GiB ceiling.");
  process.exitCode = 1;
}
