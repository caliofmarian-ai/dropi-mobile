import { Text, TouchableOpacity, View } from "react-native";

export function MarketplaceOrderReadFeedback({
  loading,
  loadingMessage = "Loading orders…",
  unavailableMessage,
  onRetry,
}: {
  loading: boolean;
  loadingMessage?: string;
  unavailableMessage: string;
  onRetry: () => void;
}) {
  return (
    <View className="items-center px-4 py-8">
      <Text accessibilityLiveRegion="polite" className="text-center text-base text-muted">
        {loading ? loadingMessage : unavailableMessage}
      </Text>
      {!loading && (
        <TouchableOpacity accessibilityRole="button" className="mt-2 min-h-11 justify-center px-4" onPress={onRetry}>
          <Text className="font-semibold text-primary">Try again</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
