import type { Href, Router } from "expo-router";

/** Return within the app, or open a reachable screen when a deep link has no history. */
export function safeGoBack(router: Router, fallback: Href = "/(tabs)") {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}
