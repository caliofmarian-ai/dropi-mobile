import { useState } from "react";
import { ActivityIndicator, Keyboard, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useDropiAuth } from "@/lib/auth-context";
import { filterSavedParcelAddresses, parcelPointChange } from "@/lib/private-parcel-addresses";
import { trpc } from "@/lib/trpc";
import type { PrivateParcelLocation } from "@/shared/private-parcel-policy";

const ACTION_STYLE = "min-h-11 justify-center px-2";

export function ParcelSavedAddressPicker({ userId, endpoint, disabled, allowLocation, draftLocation, onUse }: {
  userId: number;
  endpoint: "pickup" | "delivery";
  disabled: boolean;
  allowLocation: boolean;
  draftLocation?: PrivateParcelLocation;
  onUse: (address: string, location?: PrivateParcelLocation) => void;
}) {
  const { token, isCurrentSession } = useDropiAuth();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const addresses = trpc.dropiAuth.savedAddresses.useQuery(
    { expectedUserId: userId },
    { enabled: open && !disabled, staleTime: 0, networkMode: "always" },
  );
  const matches = addresses.isSuccess && !addresses.isFetching
    ? filterSavedParcelAddresses(addresses.data, query) : [];
  const selected = matches.find(({ id }) => id === selectedId);
  const savedLocation = allowLocation ? selected?.location : undefined;
  const replacesPoint = parcelPointChange(draftLocation, savedLocation) === "replace";
  const addressOnlyHint = draftLocation ? `Removes the attached ${endpoint} GPS point.` : undefined;
  const useSavedPointHint = replacesPoint ? `Replaces the attached ${endpoint} GPS point.` : undefined;
  const addressOnlyLabel = savedLocation ? `Use address only for ${endpoint}` : `Use for ${endpoint}`;
  const useSavedPointLabel = `Use address and GPS point for ${endpoint}`;

  function close() {
    setOpen(false);
    setQuery("");
    setSelectedId(null);
  }

  function changeSearch(value: string) {
    setQuery(value);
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
              <TextInput
                accessibilityLabel={`Search saved ${endpoint} addresses`}
                placeholder="Search saved addresses"
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={changeSearch}
                editable={!disabled}
                autoCorrect={false}
                returnKeyType="search"
                className="text-foreground min-h-11 px-2 border border-border rounded-lg"
              />
              {matches.length === 0 && (
                <View>
                  <Text accessibilityLiveRegion="polite" className="text-muted mt-2">No matching saved addresses.</Text>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled}
                    onPress={() => changeSearch("")}>
                    <Text className="text-primary">Clear search</Text>
                  </TouchableOpacity>
                </View>
              )}
              {matches.map((item) => (
                <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: selectedId === item.id }}
                  className={ACTION_STYLE} disabled={disabled} onPress={() => {
                    setSelectedId(item.id);
                    Keyboard.dismiss();
                  }}>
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
                        accessibilityLabel={useSavedPointLabel} accessibilityHint={useSavedPointHint} onPress={() => apply(true)}>
                        <Text className="text-primary font-semibold">{useSavedPointLabel}</Text>
                        {useSavedPointHint && <Text className="text-xs text-muted">{useSavedPointHint}</Text>}
                      </TouchableOpacity>
                    </>
                  )}
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled}
                    accessibilityLabel={addressOnlyLabel} accessibilityHint={addressOnlyHint} onPress={() => apply(false)}>
                    <Text className="text-primary font-semibold">{addressOnlyLabel}</Text>
                    {addressOnlyHint && <Text className="text-xs text-muted">{addressOnlyHint}</Text>}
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
