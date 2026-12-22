import { readFileSync } from "node:fs";

const storageCeiling = 2 * 1024 ** 3;
const ownerApkArtifactNames = [
  "dropi-standalone-owner-apk",
  "android-owner-apk-emulator-evidence",
];
const [profile = "owner-apk", payloadBytes] = process.argv.slice(2);
const playBundle = profile === "play-bundle";
if (!playBundle && profile !== "owner-apk") {
  throw new Error("Unknown Android artifact profile.");
}

function isNonnegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// Reserve space for the ZIP wrapper around the measured APK or encrypted bundle.
const archiveOverhead = 1024 ** 2;
const measuredReserve = payloadBytes === undefined ? 0 : Number(payloadBytes) + archiveOverhead;
const artifact = playBundle ? "Play bundle" : "APK";
if (payloadBytes !== undefined && (!/^[1-9]\d*$/.test(payloadBytes) || !isNonnegativeInteger(measuredReserve))) {
  throw new Error("Could not verify the " + artifact + " delivery size.");
}
const minimumBuildReserve = playBundle ? 56 * 1024 ** 2 : 54_456_524;
const artifactNames = playBundle ? ["dropi-encrypted-play-bundle"] : ownerApkArtifactNames;
const reserveLabel = playBundle ? "Play bundle archive" : "APK and emulator";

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
  ), name === artifactNames[0] ? measuredReserve : 0);
  return sum + largest;
}, 0);

const reservedBytes = Math.max(buildReserve, minimumBuildReserve);
const projectedBytes = liveBytes + reservedBytes;
const action = payloadBytes === undefined ? "build" : "upload";
console.log(`Repository artifacts: ${liveBytes} bytes. ${reserveLabel} reserve: ${reservedBytes} bytes.`);
console.log(`Estimated after ${action}: ${projectedBytes} / ${storageCeiling} bytes.`);
if (projectedBytes > storageCeiling) {
  const shortage = projectedBytes - storageCeiling;
  const now = Date.now();
  const scheduledExpirations = liveArtifacts
    .filter((artifact) => typeof artifact.expires_at === "string")
    .map((artifact) => ({ time: Date.parse(artifact.expires_at), bytes: artifact.size_in_bytes }))
    .filter(({ time }) => time > now)
    .sort((a, b) => a.time - b.time);
  let scheduledBytes = 0;
  const firstPossibleRetry = scheduledExpirations.find(({ bytes }) => {
    scheduledBytes += bytes;
    return scheduledBytes >= shortage;
  });

  console.error(`${artifact} ${action} deferred: estimated artifact storage exceeds the repository's 2 GiB ceiling.`);
  console.error(`Additional capacity needed at the current build reserve: ${shortage} bytes.`);
  if (firstPossibleRetry) {
    console.error(`Known artifact expirations could make room after ${new Date(firstPossibleRetry.time).toISOString()}.`);
  } else {
    console.error("Known future artifact expirations do not establish when enough space will be available.");
  }
  const retryAction = action === "build" ? "requesting the build" : "uploading the archive";
  console.error(`Recheck live inventory and account allowance before ${retryAction}.`);
  process.exitCode = 1;
}
