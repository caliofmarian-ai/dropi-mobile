import { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";

const ACTION_STYLE = "min-h-11 justify-center px-2";

export function ParcelSavedAddressPicker({ userId, endpoint, disabled, onUse }: {
  userId: number;
  endpoint: "pickup" | "delivery";
  disabled: boolean;
  onUse: (address: string) => void;
}) {
  const { token, isCurrentSession } = useDropiAuth();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const addresses = trpc.dropiAuth.savedAddresses.useQuery(
    { expectedUserId: userId },
    { enabled: open && !disabled, staleTime: 0, networkMode: "always" },
  );
  const selected = addresses.isSuccess && !addresses.isFetching
    ? addresses.data.find(({ id }) => id === selectedId) : undefined;

  function close() {
    setOpen(false);
    setSelectedId(null);
  }

  function apply() {
    if (!selected || disabled || !isCurrentSession(token)) return;
    onUse(selected.address);
    close();
  }

  return (
    <View>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open, disabled }}
        className={ACTION_STYLE} disabled={disabled}
        onPress={() => { if (open) close(); else setOpen(true); }}>
        <Text className="text-primary font-semibold">{open ? "Hide saved addresses" : `Choose saved ${endpoint} address`}</Text>
      </TouchableOpacity>
      {open && (
        <View className="border border-border rounded-lg p-2 mb-2">
          {addresses.isError ? (
            <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled} onPress={() => void addresses.refetch()}>
              <Text className="text-primary">Retry saved addresses</Text>
            </TouchableOpacity>
          ) : addresses.isPending || addresses.isFetching ? (
            <ActivityIndicator accessibilityLabel="Loading saved addresses" />
          ) : addresses.data.length === 0 ? (
            <Text className="text-muted">Add an address in Profile → Saved addresses.</Text>
          ) : (
            <>
              {addresses.data.map((item) => (
                <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: selectedId === item.id }}
                  className={ACTION_STYLE} disabled={disabled} onPress={() => setSelectedId(item.id)}>
                  <Text className="text-foreground font-semibold">{item.label}</Text>
                  {selectedId === item.id && <Text className="text-foreground">{item.address}</Text>}
                </TouchableOpacity>
              ))}
              {selected && (
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled} onPress={apply}>
                  <Text className="text-primary font-semibold">Use for {endpoint}</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
