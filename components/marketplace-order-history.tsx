import { Text, View } from "react-native";
import { MarketplaceOrderReadFeedback } from "@/components/marketplace-order-read-feedback";
import { getMarketplaceOrderHistoryLabel } from "@/lib/marketplace-order-history";

type HistoryEvent = {
  id: number;
  action: string;
  actorRole: string;
  details?: unknown;
  createdAt: string;
};

export function MarketplaceOrderHistory({ events, loading, onRetry }: {
  events: readonly HistoryEvent[] | undefined;
  loading: boolean;
  onRetry: () => void;
}) {
  return (
    <View className="mx-4 bg-surface border border-border rounded-xl p-4 mb-4">
      <Text className="text-base font-semibold text-foreground mb-2">Verified History</Text>
      {!events ? (
        <MarketplaceOrderReadFeedback
          loading={loading}
          loadingMessage="Loading order history…"
          unavailableMessage="Order history unavailable"
          onRetry={onRetry}
        />
      ) : events.length === 0 ? (
        <Text className="text-xs text-muted">No audit events recorded yet.</Text>
      ) : (
        events.slice(0, 12).map((event) => (
          <View key={event.id} className="py-2 border-b border-border">
            <Text className="text-sm text-foreground">
              {getMarketplaceOrderHistoryLabel(event.action, event.details)}
            </Text>
            <Text className="text-xs text-muted">
              {event.actorRole} • {new Date(event.createdAt).toLocaleString()}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}
