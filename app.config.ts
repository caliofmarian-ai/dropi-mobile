// Load environment variables with proper priority (system > .env)
import "./scripts/load-env.js";
import type { ExpoConfig } from "expo/config";

// Bundle ID format: space.manus.<project_name_dots>.<timestamp>
const rawBundleId = "space.manus.dropi.mobile.t20260627";
const bundleId =
  rawBundleId
    .replace(/[-_]/g, ".")
    .replace(/[^a-zA-Z0-9.]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .toLowerCase()
    .split(".")
    .map((segment) => {
      return /^[a-zA-Z]/.test(segment) ? segment : "x" + segment;
    })
    .join(".") || "space.manus.app";

const timestamp = bundleId.split(".").pop()?.replace(/^t/, "") ?? "";
const schemeFromBundleId = `manus${timestamp}`;

// EAS Project ID configurat: 4720acfb-4ff2-4a5d-85eb-8ff14c439ea6
// Poate fi suprascris prin env var EAS_PROJECT_ID dacă e necesar
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID ?? "4720acfb-4ff2-4a5d-85eb-8ff14c439ea6";
const githubSha = process.env.GITHUB_SHA ?? "";
const bundleRevision = process.env.GITHUB_ACTIONS === "true" && /^[a-f0-9]{40}$/.test(githubSha)
  ? githubSha
  : undefined;


const env = {
  appName: "DROPi",
  appSlug: "dropiexpodev",
  logoUrl: "/manus-storage/dropi-icon_40f34a24.png",
  scheme: schemeFromBundleId,
  iosBundleId: bundleId,
  androidPackage: bundleId,
};

const config: ExpoConfig = {
  name: env.appName,
  slug: env.appSlug,
  version: "1.0.3",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: env.scheme,
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  // EAS Updates — Over-The-Air updates without rebuilding the APK.
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    checkAutomatically: "ON_LOAD",
  },
  // Build and OTA compatibility is intentionally release-version based.
  // Any native-runtime change must bump `version` and produce a new binary.
  runtimeVersion: {
    policy: "appVersion",
  },
  extra: {
    ...(bundleRevision ? { bundleRevision } : {}),
    // Native runtime fallback for the public API endpoint. JavaScript env remains
    // the primary source; this value prevents a valid build from crashing if an
    // OTA bundle cannot read the injected EXPO_PUBLIC variable directly.
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "",
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: env.iosBundleId,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    adaptiveIcon: {
      backgroundColor: "#0066FF",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    edgeToEdgeEnabled: true,
    predictiveBackGestureEnabled: false,
    package: env.androidPackage,
    permissions: ["POST_NOTIFICATIONS"],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          {
            scheme: env.scheme,
            host: "*",
          },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    [
      "expo-image-picker",
      {
        photosPermission: "Allow DROPi to select real item photos for Marketplace listings.",
        cameraPermission: "Allow DROPi to take real item photos for Marketplace listings.",
        microphonePermission: false,
      },
    ],
    [
      "expo-audio",
      {
        microphonePermission: "Allow $(PRODUCT_NAME) to access your microphone.",
      },
    ],
    [
      "expo-video",
      {
        supportsBackgroundPlayback: true,
        supportsPictureInPicture: true,
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: "#0066FF",
        dark: {
          backgroundColor: "#001A40",
        },
      },
    ],
    [
      "expo-build-properties",
      {
        android: {
          buildArchs: ["armeabi-v7a", "arm64-v8a"],
          minSdkVersion: 24,
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
