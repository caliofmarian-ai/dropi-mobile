import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { useRefreshOnForeground } from "@/hooks/use-refresh-on-foreground";
import { useDropiAuth } from "@/lib/auth-context";
import { filterSavedParcelAddresses, parcelPointChange, replacesParcelAddress } from "@/lib/private-parcel-addresses";
import { trpc } from "@/lib/trpc";
import { hasVisibleMarketplaceText } from "@/shared/marketplace-visible-text";
import type { PrivateParcelLocation } from "@/shared/private-parcel-policy";
import { sameSavedAddressSnapshot, type SavedAddressSnapshot } from "@/shared/saved-account-address";

const ACTION_STYLE = "min-h-11 justify-center px-2";

export function ParcelSavedAddressPicker({ userId, endpoint, disabled, allowLocation, draftAddress, draftLocation, onUse, onEnterManually }: {
  userId: number;
  endpoint: "pickup" | "delivery";
  disabled: boolean;
  allowLocation: boolean;
  draftAddress: string;
  draftLocation?: PrivateParcelLocation;
  onUse: (address: string, location?: PrivateParcelLocation) => void;
  onEnterManually: () => void;
}) {
  const { token, isCurrentSession } = useDropiAuth();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<(SavedAddressSnapshot & { id: string }) | null>(null);
  const [query, setQuery] = useState("");
  const [pendingUse, setPendingUse] = useState<{
    includeLocation: boolean;
    draftAddress: string;
    draftLocation?: PrivateParcelLocation;
  } | null>(null);
  const [needsReselection, setNeedsReselection] = useState(false);
  const refreshingAddresses = useRef(false);
  const scope = { expectedUserId: userId };
  const utils = trpc.useUtils();
  const canRead = open && !disabled && Boolean(token);
  const addresses = trpc.dropiAuth.savedAddresses.useQuery(
    scope,
    { enabled: canRead, staleTime: 0, networkMode: "always" },
  );
  const { refetch } = addresses;
  const refresh = useCallback(async () => {
    if (!canRead || refreshingAddresses.current) return;
    refreshingAddresses.current = true;
    setPendingUse(null);
    try {
      await refetch({ cancelRefetch: false });
    } finally {
      refreshingAddresses.current = false;
    }
  }, [canRead, refetch]);
  useRefreshOnForeground(canRead, refresh);

  const unavailable = addresses.isError || addresses.isPaused;
  const addressesReady = addresses.isSuccess && !addresses.isFetching && !unavailable;
  const matches = addressesReady
    ? filterSavedParcelAddresses(addresses.data, query) : [];
  const addressesNeedRepair = addressesReady && addresses.data.some(({ address }) => !hasVisibleMarketplaceText(address));
  const selected = selection && matches.find((item) => item.id === selection.id && sameSavedAddressSnapshot(item, selection));
  const selectionChanged = !!selection && addressesReady && !selected;
  // Keep the search mounted across refetches so Android retains the typed text and focus.
  const showSearch = Boolean(addresses.data?.length || query.length);
  useEffect(() => {
    if (!selectionChanged) return;
    setSelection(null);
    setNeedsReselection(true);
    setPendingUse(null);
  }, [selectionChanged]);
  useEffect(() => {
    setPendingUse(null);
  }, [draftAddress, draftLocation, allowLocation]);
  const savedLocation = allowLocation ? selected?.location : undefined;
  const replacesPoint = parcelPointChange(draftLocation, savedLocation) === "replace";
  const addressOnlyHint = draftLocation ? `Removes the attached ${endpoint} GPS point.` : undefined;
  const useSavedPointHint = replacesPoint ? `Replaces the attached ${endpoint} GPS point.` : undefined;
  const addressOnlyLabel = savedLocation ? `Use address only for ${endpoint}` : `Use for ${endpoint}`;
  const useSavedPointLabel = `Use address and GPS point for ${endpoint}`;
  const confirmation = selected && pendingUse && pendingUse.draftAddress === draftAddress
    && pendingUse.draftLocation === draftLocation ? pendingUse : null;
  const replacesAddress = selected ? replacesParcelAddress(draftAddress, selected.address) : false;

  function close() {
    setOpen(false);
    setPendingUse(null);
    setQuery("");
    setSelection(null);
    setNeedsReselection(false);
  }

  function changeSearch(value: string) {
    setQuery(value);
    setSelection(null);
    setPendingUse(null);
  }

  function apply(includeLocation: boolean, confirmed = false) {
    if (!selected || disabled || !isCurrentSession(token)) return;
    if (refreshingAddresses.current) return;
    const current = utils.dropiAuth.savedAddresses.getData(scope)?.find(({ id }) => id === selected.id);
    if (!hasVisibleMarketplaceText(current?.address) || !sameSavedAddressSnapshot(current, selected)) return;
    if (includeLocation && !savedLocation) return;
    const pointChange = parcelPointChange(draftLocation, includeLocation ? savedLocation : undefined);
    if (confirmed && confirmation?.includeLocation !== includeLocation) return;
    if (!confirmed && (replacesAddress || pointChange)) {
      setPendingUse({ includeLocation, draftAddress, draftLocation });
      return;
    }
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
      {open && token && (
        <View className="border border-border rounded-lg p-2 mb-2">
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            className={ACTION_STYLE}
            onPress={() => {
              close();
              onEnterManually();
            }}
          >
            <Text className="text-primary font-semibold">Edit {endpoint} address manually</Text>
          </TouchableOpacity>
          {(selectionChanged || needsReselection) && (
            <Text accessibilityLiveRegion="polite" className="text-muted mb-2">
              This saved address changed or was removed. Select an address again.
            </Text>
          )}
          {showSearch && (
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
          )}
          {(addresses.isSuccess || unavailable) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: addresses.isFetching, disabled: disabled || addresses.isFetching }}
              className={ACTION_STYLE}
              disabled={disabled || addresses.isFetching}
              onPress={() => void refresh()}
            >
              <Text className="text-primary">
                {addresses.isFetching ? "Refreshing saved addresses…" : unavailable ? "Retry saved addresses" : "Refresh saved addresses"}
              </Text>
            </TouchableOpacity>
          )}
          {unavailable ? !addresses.isFetching && (
            <Text accessibilityLiveRegion="polite" className="text-muted">
              Saved addresses could not be loaded.
            </Text>
          ) : addresses.isPending || addresses.isFetching ? (
            <ActivityIndicator accessibilityLabel="Loading saved addresses" />
          ) : addresses.data.length === 0 ? (
            <Text className="text-muted">Add an address in Profile → Saved addresses.</Text>
          ) : (
            <>
              {addressesNeedRepair && (
                <Text accessibilityLiveRegion="polite" className="text-muted mt-2">
                  A saved address has no readable street. Edit it in Profile → Saved addresses or enter the address manually.
                </Text>
              )}
              {matches.length === 0 && query.trim().length > 0 && (
                <View>
                  <Text accessibilityLiveRegion="polite" className="text-muted mt-2">No matching saved addresses.</Text>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled}
                    onPress={() => changeSearch("")}>
                    <Text className="text-primary">Clear search</Text>
                  </TouchableOpacity>
                </View>
              )}
              {matches.map((item) => {
                const label = hasVisibleMarketplaceText(item.label) ? item.label : "Saved address";
                return (
                  <TouchableOpacity
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}, ${item.address}`}
                    accessibilityState={{ selected: selected?.id === item.id, disabled }}
                    className={`${ACTION_STYLE} rounded-lg py-2 ${selected?.id === item.id ? "bg-primary/10" : ""}`}
                    disabled={disabled}
                    onPress={() => {
                      setSelection(item);
                      setNeedsReselection(false);
                      setPendingUse(null);
                      Keyboard.dismiss();
                    }}
                  >
                    <Text className="text-foreground font-semibold">{label}</Text>
                    <Text className="text-muted">{item.address}</Text>
                  </TouchableOpacity>
                );
              })}
              {confirmation ? (
                <View className="gap-1">
                  <Text accessibilityLiveRegion="polite" className="font-semibold text-foreground">
                    Replace {endpoint} details?
                  </Text>
                  {replacesAddress && <Text className="text-muted">This replaces the address entered in the draft.</Text>}
                  {confirmation.includeLocation && useSavedPointHint && <Text className="text-muted">{useSavedPointHint}</Text>}
                  {!confirmation.includeLocation && addressOnlyHint && <Text className="text-muted">{addressOnlyHint}</Text>}
                  <View className="flex-row flex-wrap gap-x-2">
                    <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE}
                      onPress={() => setPendingUse(null)}>
                      <Text className="font-semibold text-primary">Keep entered details</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={disabled}
                      accessibilityState={{ disabled }} onPress={() => apply(confirmation.includeLocation, true)}>
                      <Text className="font-semibold text-primary">Replace {endpoint} details</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : selected ? (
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
              ) : null}
            </>
          )}
        </View>
      )}
    </View>
  );
}
