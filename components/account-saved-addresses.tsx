import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useDropiAuth } from "@/lib/auth-context";
import { PrivateParcelLocationError, readPrivateParcelDeviceLocation } from "@/lib/private-parcel-location";
import { trpc } from "@/lib/trpc";
import { hasVisibleMarketplaceText } from "@/shared/marketplace-visible-text";
import type { PrivateParcelLocation } from "@/shared/private-parcel-policy";
import { SAVED_ADDRESS_LABEL_MAX_LENGTH, SAVED_ADDRESS_LIMIT, SAVED_ADDRESS_MAX_LENGTH, savedAddressStreetEdit, type SavedAddressSnapshot } from "@/shared/saved-account-address";
import { PROFILE_LABELS, type ProfileLanguage } from "@/shared/profile-language";
import { SAVED_ADDRESS_LABELS } from "@/shared/saved-address-language";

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

type AddressFeedback = "removed" | "saved" | "stale" | "duplicate" | "unconfirmed"
  | PrivateParcelLocationError["code"];

export function AccountSavedAddresses({ userId, language }: { userId: number; language: ProfileLanguage }) {
  const labels = SAVED_ADDRESS_LABELS[language];
  const { token, isCurrentSession } = useDropiAuth();
  const scope = { expectedUserId: userId };
  const utils = trpc.useUtils();
  const addresses = trpc.dropiAuth.savedAddresses.useQuery(scope, { refetchOnMount: "always", networkMode: "always" });
  const change = trpc.dropiAuth.changeSavedAddress.useMutation({ retry: false, networkMode: "always" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState<AddressRemoval | null>(null);
  const [feedback, setFeedback] = useState<AddressFeedback>();
  const busy = useRef(false);
  const [capturingLocation, setCapturingLocation] = useState(false);
  const locationRequest = useRef<AbortController | null>(null);
  const labelIsReadable = hasVisibleMarketplaceText(draft?.label);
  const streetIsReadable = hasVisibleMarketplaceText(draft?.address);
  const canSave = labelIsReadable && streetIsReadable && !change.isPending && !capturingLocation;
  const labelNeedsCorrection = !!draft && !!(draft.id || draft.label) && !labelIsReadable;
  const streetNeedsCorrection = !!draft && !!(draft.id || draft.address) && !streetIsReadable;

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
    setFeedback(undefined);
  }

  async function captureLocation() {
    if (Platform.OS === "web" || !draft || !streetIsReadable || busy.current
      || locationRequest.current || !isCurrentSession(token)) return;
    const controller = new AbortController();
    const { id, address } = draft;
    locationRequest.current = controller;
    setCapturingLocation(true);
    setFeedback(undefined);
    const currentRequest = () => locationRequest.current === controller && isCurrentSession(token);
    try {
      const location = await readPrivateParcelDeviceLocation(controller.signal);
      if (!location || !currentRequest()) return;
      setDraft((current) => current && current.id === id && current.address === address
        ? { ...current, location, capturedLocation: location } : current);
    } catch (error) {
      if (currentRequest()) setFeedback(error instanceof PrivateParcelLocationError ? error.code : "locationUnavailable");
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
    setFeedback(undefined);
    try {
      await utils.dropiAuth.savedAddresses.cancel(scope);
      if (!isCurrentSession(token)) return;
      const saved = await change.mutateAsync({ ...scope, ...input });
      if (!isCurrentSession(token)) return;
      utils.dropiAuth.savedAddresses.setData(scope, saved);
      setConfirmRemoval(null);
      setDraft(null);
      setFeedback(input.action === "remove" ? "removed" : "saved");
    } catch (error) {
      if (!isCurrentSession(token)) return;
      const details = error as { data?: { code?: string } };
      if (details.data?.code === "PRECONDITION_FAILED") {
        setDraft(null);
        setConfirmRemoval(null);
        setFeedback("stale");
      } else {
        setFeedback(details.data?.code === "CONFLICT" ? "duplicate" : "unconfirmed");
      }
      void addresses.refetch();
    } finally {
      busy.current = false;
    }
  }

  return (
    <View className="bg-surface border border-border rounded-xl p-4 mb-4">
      <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">{labels.title}</Text>
      <Text className="text-xs text-muted mt-1">{labels.explanation}</Text>
      {addresses.isError ? (
        <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} onPress={() => void addresses.refetch()}>
          <Text className="text-primary">{labels.retry}</Text>
        </TouchableOpacity>
      ) : addresses.isPending ? (
        <ActivityIndicator accessibilityLabel={labels.loading} />
      ) : (
        <>
          {addresses.data.length === 0 && <Text className="text-xs text-muted mt-3">{labels.empty}</Text>}
          {addresses.data.map(({ id, ...item }) => (
            <View key={id} className="mt-3 border-t border-border pt-3">
              <Text className="text-sm font-semibold text-foreground">{item.label}</Text>
              <Text className="text-sm text-foreground">{item.address}</Text>
              {!!item.location && <Text className="text-xs text-muted">{labels.pointSaved}</Text>}
              {confirmRemoval?.id === id ? (
                <View className="flex-row flex-wrap">
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => void update(confirmRemoval)}>
                    <Text className="text-error">{labels.confirmRemoval}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => setConfirmRemoval(null)}>
                    <Text className="text-primary">{labels.keepAddress}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View className="flex-row flex-wrap">
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={labels.editNamed(item.label)}
                    className={ACTION_STYLE} disabled={change.isPending} onPress={() => { setConfirmRemoval(null); openDraft({ id, ...item, expectedAddress: item }); }}>
                    <Text className="text-primary">{labels.edit}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={labels.removeNamed(item.label)}
                    className={ACTION_STYLE} disabled={change.isPending} onPress={() => { openDraft(null); setConfirmRemoval({ action: "remove", id, expectedAddress: item }); }}>
                    <Text className="text-error">{labels.remove}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}

          {draft ? (
            <View className="mt-3 gap-2">
              <TextInput accessibilityLabel={labels.label} placeholder={labels.label} maxLength={SAVED_ADDRESS_LABEL_MAX_LENGTH}
                accessibilityHint={labelNeedsCorrection ? labels.readableLabel : undefined}
                editable={!change.isPending} value={draft.label} onChangeText={(label) => setDraft({ ...draft, label })}
                className="text-foreground min-h-11 px-3 border border-border rounded-lg" />
              {labelNeedsCorrection && <Text accessibilityLiveRegion="polite" className="text-xs text-error">{labels.readableLabel}</Text>}
              <TextInput accessibilityLabel={labels.street} placeholder={labels.street} maxLength={SAVED_ADDRESS_MAX_LENGTH}
                accessibilityHint={streetNeedsCorrection ? labels.readableStreet : undefined}
                multiline editable={!change.isPending} value={draft.address} onChangeText={(address) => {
                  stopLocationCapture();
                  setFeedback(undefined);
                  setDraft((current) => current
                    ? { ...current, ...savedAddressStreetEdit(current.address, address) }
                    : current);
                }}
                className="text-foreground min-h-14 px-3 py-2 border border-border rounded-lg" />
              {streetNeedsCorrection && <Text accessibilityLiveRegion="polite" className="text-xs text-error">{labels.readableStreet}</Text>}
              {Platform.OS !== "web" && (
                <View>
                  <Text className="text-xs text-muted">{labels.pointInstructions}</Text>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE}
                    disabled={change.isPending || !streetIsReadable}
                    accessibilityState={{ disabled: change.isPending || !streetIsReadable }}
                    onPress={() => { if (capturingLocation) stopLocationCapture(); else void captureLocation(); }}>
                    <Text className="text-primary">{capturingLocation ? labels.cancelCapture : labels.capture}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {!!draft.location && (
                <View>
                  <Text className="text-xs text-muted">{labels.point}: {draft.location.latitude.toFixed(5)}, {draft.location.longitude.toFixed(5)}</Text>
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => {
                      stopLocationCapture();
                      setDraft((current) => current ? { ...current, location: null, capturedLocation: null } : current);
                    }}>
                    <Text className="text-primary">{labels.removePoint}</Text>
                  </TouchableOpacity>
                </View>
              )}
              <View className="flex-row flex-wrap">
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE}
                  disabled={!canSave} accessibilityState={{ disabled: !canSave }}
                  onPress={() => {
                    if (!canSave) return;
                    const { id, label, address, capturedLocation, expectedAddress } = draft;
                    void update({ action: "save", id, label, address, capturedLocation, expectedAddress });
                  }}>
                  <Text className={canSave ? "text-primary" : "text-muted"}>
                    {change.isPending ? labels.saving : labels.save}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending} onPress={() => openDraft(null)}>
                  <Text className="text-primary">{PROFILE_LABELS[language].cancel}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : addresses.data.length < SAVED_ADDRESS_LIMIT && (
            <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
              onPress={() => { setConfirmRemoval(null); openDraft(EMPTY_DRAFT); }}>
              <Text className="text-primary font-semibold">{labels.add}</Text>
            </TouchableOpacity>
          )}
        </>
      )}
      {feedback && <Text accessibilityLiveRegion="polite" className="text-xs text-foreground mt-2">{labels[feedback]}</Text>}
    </View>
  );
}
