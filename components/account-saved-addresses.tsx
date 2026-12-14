import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useDropiAuth } from "@/lib/auth-context";
import { readPrivateParcelDeviceLocation } from "@/lib/private-parcel-location";
import { trpc } from "@/lib/trpc";
import type { PrivateParcelLocation } from "@/shared/private-parcel-policy";
import { SAVED_ADDRESS_LABEL_MAX_LENGTH, SAVED_ADDRESS_LIMIT, SAVED_ADDRESS_MAX_LENGTH, type SavedAddressSnapshot } from "@/shared/saved-account-address";

const EMPTY_DRAFT = { label: "", address: "" };
const ACTION_STYLE = "min-h-11 justify-center px-2";
type Draft = typeof EMPTY_DRAFT & {
  id?: string;
  location?: PrivateParcelLocation | null;
  capturedLocation?: PrivateParcelLocation | null;
  expectedAddress?: SavedAddressSnapshot;
};
type AddressRemoval = { action: "remove"; id: string; expectedAddress: SavedAddressSnapshot };
type AddressChange = ({ action: "save" } & Omit<Draft, "location">) | AddressRemoval;

export function AccountSavedAddresses({ userId }: { userId: number }) {
  const { token, isCurrentSession } = useDropiAuth();
  const scope = { expectedUserId: userId };
  const utils = trpc.useUtils();
  const addresses = trpc.dropiAuth.savedAddresses.useQuery(scope, { refetchOnMount: "always", networkMode: "always" });
  const change = trpc.dropiAuth.changeSavedAddress.useMutation({ retry: false, networkMode: "always" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState<AddressRemoval | null>(null);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  const [capturingLocation, setCapturingLocation] = useState(false);
  const locationRequest = useRef<AbortController | null>(null);

  useEffect(() => () => {
    const request = locationRequest.current;
    locationRequest.current = null;
    request?.abort();
  }, [token]);

  function stopLocationCapture() {
    locationRequest.current?.abort();
    locationRequest.current = null;
    setCapturingLocation(false);
  }

  function openDraft(next: Draft | null) {
    stopLocationCapture();
    setDraft(next);
    setMessage("");
  }

  async function captureLocation() {
    if (Platform.OS === "web" || !draft?.address.trim() || busy.current
      || locationRequest.current || !isCurrentSession(token)) return;
    const controller = new AbortController();
    const { id, address } = draft;
    locationRequest.current = controller;
    setCapturingLocation(true);
    setMessage("");
    const currentRequest = () => locationRequest.current === controller && isCurrentSession(token);
    try {
      const location = await readPrivateParcelDeviceLocation(controller.signal);
      if (!location || !currentRequest()) return;
      setDraft((current) => current && current.id === id && current.address === address
        ? { ...current, location, capturedLocation: location } : current);
    } catch (error) {
      if (currentRequest()) setMessage(error instanceof Error ? error.message : "Current location is unavailable.");
    } finally {
      if (currentRequest()) {
        locationRequest.current = null;
        setCapturingLocation(false);
      }
    }
  }

  async function update(input: AddressChange) {
    if (busy.current || locationRequest.current || !addresses.isSuccess || addresses.isFetching || !isCurrentSession(token)) return;
    busy.current = true;
    setMessage("");
    try {
      await utils.dropiAuth.savedAddresses.cancel(scope);
      if (!isCurrentSession(token)) return;
      const saved = await change.mutateAsync({ ...scope, ...input });
      if (!isCurrentSession(token)) return;
      utils.dropiAuth.savedAddresses.setData(scope, saved);
      setConfirmRemoval(null);
      setDraft(null);
      setMessage(input.action === "remove" ? "Address removed." : "Address saved.");
    } catch (error) {
      if (!isCurrentSession(token)) return;
      const details = error as { data?: { code?: string } };
      if (details.data?.code === "PRECONDITION_FAILED") {
        setDraft(null);
        setConfirmRemoval(null);
        setMessage("This saved address changed. Review the refreshed list and try again.");
      } else {
        setMessage(details.data?.code === "CONFLICT"
          ? "That label is already in use. Choose a different one."
          : "The change could not be confirmed. Check your saved addresses before retrying.");
      }
      void addresses.refetch();
    } finally {
      busy.current = false;
    }
  }

  return (
    <View className="bg-surface border border-border rounded-xl p-4 mb-4">
      <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">Saved addresses</Text>
      <Text className="text-xs text-muted mt-1">Save addresses for your own future private parcels.</Text>
      {addresses.isError ? (
        <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} onPress={() => void addresses.refetch()}>
          <Text className="text-primary">Retry saved addresses</Text>
        </TouchableOpacity>
      ) : addresses.isPending ? (
        <ActivityIndicator accessibilityLabel="Loading saved addresses" />
      ) : (
        <>
          {addresses.data.length === 0 && <Text className="text-xs text-muted mt-3">No saved addresses yet.</Text>}
          {addresses.data.map(({ id, ...item }) => (
            <View key={id} className="mt-3 border-t border-border pt-3">
              <Text className="text-sm font-semibold text-foreground">{item.label}</Text>
              <Text className="text-sm text-foreground">{item.address}</Text>
              {!!item.location && <Text className="text-xs text-muted">GPS point saved</Text>}
              {confirmRemoval?.id === id ? (
                <View className="flex-row flex-wrap">
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => void update(confirmRemoval)}>
                    <Text className="text-error">Confirm removal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => setConfirmRemoval(null)}>
                    <Text className="text-primary">Keep address</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View className="flex-row flex-wrap">
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${item.label}`}
                    className={ACTION_STYLE} disabled={change.isPending} onPress={() => { setConfirmRemoval(null); openDraft({ id, ...item, expectedAddress: item }); }}>
                    <Text className="text-primary">Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.label}`}
                    className={ACTION_STYLE} disabled={change.isPending} onPress={() => { openDraft(null); setConfirmRemoval({ action: "remove", id, expectedAddress: item }); }}>
                    <Text className="text-error">Remove</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}

          {draft ? (
            <View className="mt-3 gap-2">
              <TextInput accessibilityLabel="Address label" placeholder="Address label" maxLength={SAVED_ADDRESS_LABEL_MAX_LENGTH}
                editable={!change.isPending} value={draft.label} onChangeText={(label) => setDraft({ ...draft, label })}
                className="text-foreground min-h-11 px-3 border border-border rounded-lg" />
              <TextInput accessibilityLabel="Street address" placeholder="Street address" maxLength={SAVED_ADDRESS_MAX_LENGTH}
                multiline editable={!change.isPending} value={draft.address} onChangeText={(address) => {
                  stopLocationCapture();
                  setMessage("");
                  setDraft((current) => current ? { ...current, address, location: null, capturedLocation: null } : current);
                }}
                className="text-foreground min-h-14 px-3 py-2 border border-border rounded-lg" />
              {Platform.OS !== "web" && (
                <View>
                  <Text className="text-xs text-muted">Set the point while you are at this address.</Text>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE}
                    disabled={change.isPending || !draft.address.trim()}
                    onPress={() => { if (capturingLocation) stopLocationCapture(); else void captureLocation(); }}>
                    <Text className="text-primary">{capturingLocation ? "Cancel GPS capture" : "Set GPS point from current location"}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {!!draft.location && (
                <View>
                  <Text className="text-xs text-muted">GPS point: {draft.location.latitude.toFixed(5)}, {draft.location.longitude.toFixed(5)}</Text>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => {
                      stopLocationCapture();
                      setDraft((current) => current ? { ...current, location: null, capturedLocation: null } : current);
                    }}>
                    <Text className="text-primary">Remove GPS point</Text>
                  </TouchableOpacity>
                </View>
              )}
              <View className="flex-row flex-wrap">
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE}
                  disabled={change.isPending || capturingLocation || !draft.label.trim() || !draft.address.trim()}
                  onPress={() => {
                    const { id, label, address, capturedLocation, expectedAddress } = draft;
                    void update({ action: "save", id, label, address, capturedLocation, expectedAddress });
                  }}>
                  <Text className={draft.label.trim() && draft.address.trim() ? "text-primary" : "text-muted"}>
                    {change.isPending ? "Saving…" : "Save address"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending} onPress={() => openDraft(null)}>
                  <Text className="text-primary">Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : addresses.data.length < SAVED_ADDRESS_LIMIT && (
            <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
              onPress={() => { setConfirmRemoval(null); openDraft(EMPTY_DRAFT); }}>
              <Text className="text-primary font-semibold">Add address</Text>
            </TouchableOpacity>
          )}
        </>
      )}
      {!!message && <Text accessibilityLiveRegion="polite" className="text-xs text-foreground mt-2">{message}</Text>}
    </View>
  );
}
