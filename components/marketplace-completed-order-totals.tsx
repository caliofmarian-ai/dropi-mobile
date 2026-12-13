import { Text, View } from "react-native";
import { formatMarketplaceOrderTotal } from "@/lib/marketplace-data";

type CompletedOrderTotals = {
  byCurrency: { totalAmount: number; totalCurrency: string }[];
  unavailableOrders: number;
};

export function MarketplaceCompletedOrderTotals({
  totals,
  loading = false,
}: {
  totals?: CompletedOrderTotals | null;
  loading?: boolean;
}) {
  return (
    <View className="bg-surface border border-border rounded-xl p-4 mb-4">
      <Text className="text-xs text-muted">Completed order totals</Text>
      {totals ? (
        <>
          {totals.byCurrency.map((total) => (
            <Text key={total.totalCurrency} className="text-xl font-bold text-foreground mt-1">
              {formatMarketplaceOrderTotal(total)}
            </Text>
          ))}
          {totals.byCurrency.length === 0 && (
            <Text className="text-sm text-muted mt-1">No totals with a recorded currency</Text>
          )}
          {totals.unavailableOrders > 0 && (
            <Text className="text-sm text-muted mt-1">Orders without a verifiable total: {totals.unavailableOrders}</Text>
          )}
        </>
      ) : (
        <Text className="text-sm text-muted mt-1">
          {loading ? "Loading completed order totals…" : "Completed order totals unavailable"}
        </Text>
      )}
    </View>
  );
}
