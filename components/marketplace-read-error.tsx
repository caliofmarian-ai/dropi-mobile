import { Text, TouchableOpacity, View } from "react-native";

export function MarketplaceReadError({ message, retryLabel, retrying, onRetry }: {
  message: string;
  retryLabel: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <View className="rounded-xl border border-border bg-surface px-3 py-2">
      <Text accessibilityLiveRegion="polite" className="text-sm text-muted">{message}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: retrying }}
        disabled={retrying}
        className="min-h-11 self-start justify-center"
        onPress={onRetry}
      >
        <Text className="font-semibold text-primary">{retrying ? "Retrying…" : retryLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}
