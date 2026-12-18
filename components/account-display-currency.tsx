import { useRef, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { DisplayCurrencyPicker } from "@/components/display-currency-picker";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import type { FiatCurrency } from "@/shared/fiat-currency";

export function AccountDisplayCurrency({ userId }: { userId: number }) {
  const { token, isCurrentSession } = useDropiAuth();
  const utils = trpc.useUtils();
  const scope = { expectedUserId: userId };
  const preference = trpc.dropiAuth.currencyPreference.useQuery(scope, { refetchOnMount: "always" });
  const updatePreference = trpc.dropiAuth.setCurrencyPreference.useMutation();
  const [draft, setDraft] = useState<FiatCurrency | null>();
  const [message, setMessage] = useState("");
  const saving = useRef(false);
  const savedCurrency = preference.data?.displayCurrency ?? null;
  const selectedCurrency = draft === undefined ? savedCurrency : draft;
  const canSave = preference.isSuccess && selectedCurrency !== savedCurrency
    && !preference.isFetching && !updatePreference.isPending;

  async function savePreference() {
    if (!canSave || saving.current || !isCurrentSession(token)) return;
    saving.current = true;
    setMessage("");
    try {
      await utils.dropiAuth.currencyPreference.cancel(scope);
      if (!isCurrentSession(token)) return;
      const saved = await updatePreference.mutateAsync({ ...scope, displayCurrency: selectedCurrency });
      if (!isCurrentSession(token)) return;
      utils.dropiAuth.currencyPreference.setData(scope, saved);
      if (saved.displayCurrency === selectedCurrency) {
        setDraft(undefined);
        setMessage("Display currency saved.");
      } else {
        setMessage("The saved preference changed. Review it and try again.");
      }
    } catch {
      if (!isCurrentSession(token)) return;
      setMessage("Save could not be confirmed. Checking the saved preference…");
      const current = await preference.refetch();
      if (!isCurrentSession(token)) return;
      if (current.isSuccess && current.data.displayCurrency === selectedCurrency) {
        setDraft(undefined);
        setMessage("Display currency saved.");
      } else {
        setMessage("Display currency could not be saved. Try again.");
      }
    } finally {
      saving.current = false;
    }
  }

  return (
    <View className="bg-surface border border-border rounded-xl p-4 mb-4">
      {preference.isError ? (
        <View className="gap-2">
          <Text className="text-foreground">Display currency is unavailable.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => void preference.refetch()}>
            <Text className="text-primary font-medium">Retry</Text>
          </TouchableOpacity>
        </View>
      ) : preference.isPending ? (
        <ActivityIndicator accessibilityLabel="Loading display currency" />
      ) : (
        <>
          <DisplayCurrencyPicker
            value={selectedCurrency}
            disabled={updatePreference.isPending || saving.current || preference.isFetching}
            onChange={(value) => { setDraft(value); setMessage(""); }}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            onPress={() => void savePreference()}
            className={`mt-3 min-h-11 justify-center items-center rounded-lg ${canSave ? "bg-primary" : "bg-background"}`}
          >
            <Text className={`font-semibold ${canSave ? "text-white" : "text-muted"}`}>
              {updatePreference.isPending ? "Saving…" : "Save display currency"}
            </Text>
          </TouchableOpacity>
        </>
      )}
      {!!message && <Text accessibilityLiveRegion="polite" className="text-xs text-foreground mt-2">{message}</Text>}
    </View>
  );
}
