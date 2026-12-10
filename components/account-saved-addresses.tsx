import { useRef, useState } from "react";
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import { SAVED_ADDRESS_LABEL_MAX_LENGTH, SAVED_ADDRESS_LIMIT, SAVED_ADDRESS_MAX_LENGTH } from "@/shared/saved-account-address";

const EMPTY_DRAFT = { label: "", address: "" };
const ACTION_STYLE = "min-h-11 justify-center px-2";
type Draft = typeof EMPTY_DRAFT & { id?: string };

export function AccountSavedAddresses({ userId }: { userId: number }) {
  const { token, isCurrentSession } = useDropiAuth();
  const scope = { expectedUserId: userId };
  const utils = trpc.useUtils();
  const addresses = trpc.dropiAuth.savedAddresses.useQuery(scope, { refetchOnMount: "always", networkMode: "always" });
  const change = trpc.dropiAuth.changeSavedAddress.useMutation({ retry: false, networkMode: "always" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const busy = useRef(false);

  async function update(input: { action: "save"; id?: string; label: string; address: string } | { action: "remove"; id: string }) {
    if (busy.current || !addresses.isSuccess || addresses.isFetching || !isCurrentSession(token)) return;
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
      setMessage(details.data?.code === "CONFLICT"
        ? "That label is already in use. Choose a different one."
        : "The change could not be confirmed. Check your saved addresses before retrying.");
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
          {addresses.data.map((item) => (
            <View key={item.id} className="mt-3 border-t border-border pt-3">
              <Text className="text-sm font-semibold text-foreground">{item.label}</Text>
              <Text className="text-sm text-foreground">{item.address}</Text>
              {confirmRemoval === item.id ? (
                <View className="flex-row flex-wrap">
                  <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
                    onPress={() => void update({ action: "remove", id: item.id })}>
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
                    className={ACTION_STYLE} disabled={change.isPending} onPress={() => { setConfirmRemoval(null); setDraft(item); setMessage(""); }}>
                    <Text className="text-primary">Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${item.label}`}
                    className={ACTION_STYLE} disabled={change.isPending} onPress={() => { setDraft(null); setConfirmRemoval(item.id); setMessage(""); }}>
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
                multiline editable={!change.isPending} value={draft.address} onChangeText={(address) => setDraft({ ...draft, address })}
                className="text-foreground min-h-14 px-3 py-2 border border-border rounded-lg" />
              <View className="flex-row flex-wrap">
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE}
                  disabled={change.isPending || !draft.label.trim() || !draft.address.trim()}
                  onPress={() => void update({ action: "save", ...draft })}>
                  <Text className={draft.label.trim() && draft.address.trim() ? "text-primary" : "text-muted"}>
                    {change.isPending ? "Saving…" : "Save address"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending} onPress={() => setDraft(null)}>
                  <Text className="text-primary">Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : addresses.data.length < SAVED_ADDRESS_LIMIT && (
            <TouchableOpacity accessibilityRole="button" className={ACTION_STYLE} disabled={change.isPending}
              onPress={() => { setConfirmRemoval(null); setDraft(EMPTY_DRAFT); setMessage(""); }}>
              <Text className="text-primary font-semibold">Add address</Text>
            </TouchableOpacity>
          )}
        </>
      )}
      {!!message && <Text accessibilityLiveRegion="polite" className="text-xs text-foreground mt-2">{message}</Text>}
    </View>
  );
}
