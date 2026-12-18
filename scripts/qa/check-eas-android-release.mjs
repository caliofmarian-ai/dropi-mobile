import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Only the public certificate fingerprint is selected from signing credentials.
const projectId = process.env.EAS_PROJECT_ID;
const applicationId = 'space.manus.dropi.mobile.t20260627';
if (!projectId || !process.env.EXPO_TOKEN) throw Error('Missing Expo project or read access');
const api = new URL(process.env.EXPO_PUBLIC_API_BASE_URL);
if (api.protocol !== 'https:' || /^(localhost|127\.|\[::1\])/.test(api.hostname) || api.password || api.username) {
  throw Error('Expected the public HTTPS mobile API endpoint');
}
const profile = JSON.parse(readFileSync(new URL('../../eas.json', import.meta.url), 'utf8')).build.production;
if (profile.android?.buildType !== 'app-bundle' || (profile.credentialsSource ?? 'remote') !== 'remote') {
  throw Error('The production profile must build an app bundle with Expo-managed credentials');
}

const query = `query AndroidReleasePreflight($projectId: String!, $applicationId: String!, $date: DateTime!) {
  app { byId(appId: $projectId) {
    id
    githubRepository { githubRepositoryIdentifier }
    ownerAccount {
      subscription { name }
      usageMetrics { byBillingPeriod(date: $date, service: BUILDS) {
        totalCost
        planMetrics { serviceMetric platformBreakdown { android { value limit } } }
      } }
    }
    androidAppCredentials(filter: { applicationIdentifier: $applicationId, legacyOnly: false }) {
      applicationIdentifier
      androidAppBuildCredentialsList { isDefault androidKeystore { sha256CertificateFingerprint } }
    }
  } }
}`;
const response = await fetch('https://api.expo.dev/graphql', {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
  headers: { authorization: `Bearer ${process.env.EXPO_TOKEN}`, 'content-type': 'application/json' },
  body: JSON.stringify({ query, variables: { projectId, applicationId, date: new Date().toISOString() } }),
});
if (!response.ok) throw Error(`Expo preflight returned HTTP ${response.status}`);
const result = await response.json();
const app = result?.data?.app?.byId;
if (result.errors || app?.id !== projectId) throw Error('Expo did not confirm plan, quota and public signing metadata; no build requested');
const linkedRepo = app.githubRepository?.githubRepositoryIdentifier;
if (linkedRepo != null && String(linkedRepo) !== process.env.GITHUB_REPOSITORY_ID) {
  throw Error('Expo project is linked to a different source repository; no build requested');
}
const usage = app.ownerAccount?.usageMetrics?.byBillingPeriod;
if (app.ownerAccount?.subscription?.name !== 'Free' || usage?.totalCost !== 0) {
  throw Error('Expo did not confirm an active Free plan with zero build charge; no build requested');
}
const androidMetrics = usage.planMetrics.filter(m => m.serviceMetric === 'BUILDS' && m.platformBreakdown?.android);
if (androidMetrics.length !== 1) throw Error('Expo did not provide an unambiguous Android Free quota; no build requested');
const { value, limit } = androidMetrics[0].platformBreakdown.android;
if (!Number.isInteger(limit) || !Number.isInteger(value) || limit < 1 || value < 0) {
  throw Error('Expo returned incomplete Android quota figures; no build requested');
}
if (value >= limit) throw Error(`Expo Free Android quota exhausted (${value}/${limit}); no build requested`);
const defaults = app.androidAppCredentials.filter(c => c.applicationIdentifier === applicationId)
  .flatMap(c => c.androidAppBuildCredentialsList).filter(c => c.isDefault);
const fingerprint = defaults[0]?.androidKeystore?.sha256CertificateFingerprint?.replaceAll(':', '').toLowerCase();
if (defaults.length !== 1 || !/^[0-9a-f]{64}$/.test(fingerprint ?? '')) {
  throw Error('Expo did not identify one existing Android signing certificate; no build requested');
}
const registered = process.env.ANDROID_UPLOAD_CERT_SHA256?.replace(/[\s:]/g, '').toLowerCase();
if (registered && registered !== fingerprint) throw Error('Existing Expo signer differs from registered upload fingerprint; no build requested');
writeFileSync(path.join(process.env.RUNNER_TEMP, 'dropi-eas-cert.sha256'), fingerprint, { mode: 0o600 });
writeFileSync(path.join(process.env.RUNNER_TEMP, 'dropi-eas-source'), linkedRepo == null ? 'archive' : 'git-ref');
console.log(`Expo Free plan confirmed. Android builds used: ${value} of ${limit}. Existing certificate SHA-256: ${fingerprint}.`);
