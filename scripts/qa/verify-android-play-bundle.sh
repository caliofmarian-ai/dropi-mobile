#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
bundle=$1
bundletool=$2
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

java -jar "$bundletool" validate --bundle="$bundle" >&2
java -jar "$bundletool" dump manifest --bundle="$bundle" > "$tmp/manifest.xml"
python3 - "$tmp/manifest.xml" <<'PY'
import sys
import xml.etree.ElementTree as ET

manifest = ET.parse(sys.argv[1]).getroot()
android = '{http://schemas.android.com/apk/res/android}'
if manifest.get('package') != 'space.manus.dropi.mobile.t20260627':
    raise SystemExit('Unexpected Android application ID')
if int(manifest.attrib[android + 'versionCode']) < 1:
    raise SystemExit('Missing Android version code')
sdk = manifest.find('uses-sdk')
if sdk is None or int(sdk.get(android + 'targetSdkVersion', '0')) < 1:
    raise SystemExit('Missing Android target SDK')
print('target_sdk=' + sdk.attrib[android + 'targetSdkVersion'])
application = manifest.find('application')
if application is None or application.get(android + 'debuggable', 'false') != 'false':
    raise SystemExit('Expected a non-debuggable release application')
print('package=' + manifest.attrib['package'])
print('version_name=' + manifest.attrib[android + 'versionName'])
print('version_code=' + manifest.attrib[android + 'versionCode'])
PY
java -jar "$bundletool" dump config --bundle="$bundle" > "$tmp/bundle-config.json"
python3 "$(dirname "$0")/check-android-bundle-alignment.py" "$bundle" "$tmp/bundle-config.json"
unzip -tqq "$bundle" base/assets/index.android.bundle
keytool -printcert -rfc -jarfile "$bundle" > "$tmp/certificates.pem"
openssl x509 -in "$tmp/certificates.pem" -out "$tmp/signer.pem"
if openssl x509 -in "$tmp/signer.pem" -subject -noout -nameopt RFC2253 | grep -iq 'CN=Android Debug'; then
  echo 'Bundle signed with the Android debugging certificate' >&2
  exit 1
fi
# Trust the public leaf only for this run, so strict JAR verification also checks
# that all payload entries are covered and their digests match.
keytool -importcert -noprompt -file "$tmp/signer.pem" -alias upload -keystore "$tmp/verification.p12" -storepass public-certificates >&2
jarsigner -verify -strict -keystore "$tmp/verification.p12" -storepass public-certificates "$bundle" >&2
fingerprint=$(openssl x509 -in "$tmp/signer.pem" -outform DER | sha256sum | cut -d' ' -f1)
if [[ "$fingerprint" != "${EAS_SIGNER_SHA256:?Missing pre-build EAS certificate fingerprint}" ]]; then
  echo 'Bundle signer differs from the original EAS signing certificate' >&2
  exit 1
fi
echo 'existing_eas_fingerprint=matched'
if [[ -n "${ANDROID_UPLOAD_CERT_SHA256:-}" ]]; then
  expected=$(printf '%s' "$ANDROID_UPLOAD_CERT_SHA256" | tr -d '[:space:]:' | tr '[:upper:]' '[:lower:]')
  if [[ "$expected" != "$fingerprint" ]]; then
    echo 'Signer differs from the configured upload certificate SHA-256' >&2
    exit 1
  fi
  echo 'configured_upload_fingerprint=matched'
else
  echo 'configured_upload_fingerprint=not provided'
fi
printf 'signer_sha256=%s\n' "$fingerprint"
printf 'bundle_sha256=%s\n' "$(sha256sum "$bundle" | cut -d' ' -f1)"
