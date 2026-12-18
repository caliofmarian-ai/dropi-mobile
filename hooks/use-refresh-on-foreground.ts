import { useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { AppState } from "react-native";

export function useRefreshOnForeground(enabled: boolean, refresh: () => void) {
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [enabled, refresh]));
}
