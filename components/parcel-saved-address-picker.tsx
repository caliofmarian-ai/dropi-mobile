import { useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import type { PrivateParcelLocation } from "@/shared/private-parcel-policy";

const ACTION_STYLE = "min-h-11 justify-center px-2";

export function ParcelSavedAddressPicker({ userId, endpoint, disabled, allowLocation, onUse }: {
  userId: number;
  endpoint: "pickup" | "delivery";
  disabled: boolean;
  allowLocation: boolean;
  onUse: (address: string, location?: PrivateParcelLocation) => void;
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
  const savedLocation = allowLocation ? selected?.location : undefined;

  function close() {
    setOpen(false);
    setSelectedId(null);
  }

  function apply(includeLocation: boolean) {
    if (!selected || disabled || !isCurrentSession(token)) return;
    if (includeLocation && !savedLocation) return;
    onUse(selected.address, includeLocation ? savedLocation ?? undefined : undefined);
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
                <View>
                  {savedLocation && (
                    <>
                      <Text className="text-xs text-muted">GPS point: {savedLocation.latitude.toFixed(5)}, {savedLocation.longitude.toFixed(5)}</Text>
                      <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled}
                        onPress={() => apply(true)}>
                        <Text className="text-primary font-semibold">Use address and GPS point for {endpoint}</Text>
                      </TouchableOpacity>
                    </>
                  )}
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled}
                    onPress={() => apply(false)}>
                    <Text className="text-primary font-semibold">{savedLocation ? `Use address only for ${endpoint}` : `Use for ${endpoint}`}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
