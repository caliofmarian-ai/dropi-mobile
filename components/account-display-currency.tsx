import { useRef, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { DisplayCurrencyPicker } from "@/components/display-currency-picker";
import { useDropiAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import type { FiatCurrency } from "@/shared/fiat-currency";
import { DISPLAY_CURRENCY_LABELS, PROFILE_LABELS, type ProfileLanguage } from "@/shared/profile-language";

type CurrencySaveStatus = "saved" | "changed" | "checking" | "saveFailed";

export function AccountDisplayCurrency({ userId, language }: { userId: number; language: ProfileLanguage }) {
  const labels = DISPLAY_CURRENCY_LABELS[language];
  const { token, isCurrentSession } = useDropiAuth();
  const utils = trpc.useUtils();
  const scope = { expectedUserId: userId };
  const preference = trpc.dropiAuth.currencyPreference.useQuery(scope, { refetchOnMount: "always" });
  const updatePreference = trpc.dropiAuth.setCurrencyPreference.useMutation();
  const [draft, setDraft] = useState<FiatCurrency | null>();
  const [status, setStatus] = useState<CurrencySaveStatus>();
  const saving = useRef(false);
  const savedCurrency = preference.data?.displayCurrency ?? null;
  const selectedCurrency = draft === undefined ? savedCurrency : draft;
  const canSave = preference.isSuccess && selectedCurrency !== savedCurrency
    && !preference.isFetching && !updatePreference.isPending;

  async function savePreference() {
    if (!canSave || saving.current || !isCurrentSession(token)) return;
    saving.current = true;
    setStatus(undefined);
    try {
      await utils.dropiAuth.currencyPreference.cancel(scope);
      if (!isCurrentSession(token)) return;
      const saved = await updatePreference.mutateAsync({ ...scope, displayCurrency: selectedCurrency });
      if (!isCurrentSession(token)) return;
      utils.dropiAuth.currencyPreference.setData(scope, saved);
      if (saved.displayCurrency === selectedCurrency) {
        setDraft(undefined);
        setStatus("saved");
      } else {
        setStatus("changed");
      }
    } catch {
      if (!isCurrentSession(token)) return;
      setStatus("checking");
      const current = await preference.refetch();
      if (!isCurrentSession(token)) return;
      if (current.isSuccess && current.data.displayCurrency === selectedCurrency) {
        setDraft(undefined);
        setStatus("saved");
      } else {
        setStatus("saveFailed");
      }
    } finally {
      saving.current = false;
    }
  }

  return (
    <View className="bg-surface border border-border rounded-xl p-4 mb-4">
      {preference.isError ? (
        <View className="gap-2">
          <Text className="text-foreground">{labels.unavailable}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => void preference.refetch()}>
            <Text className="text-primary font-medium">{PROFILE_LABELS[language].retry}</Text>
          </TouchableOpacity>
        </View>
      ) : preference.isPending ? (
        <ActivityIndicator accessibilityLabel={labels.loading} />
      ) : (
        <>
          <DisplayCurrencyPicker
            language={language}
            value={selectedCurrency}
            disabled={updatePreference.isPending || saving.current || preference.isFetching}
            onChange={(value) => { setDraft(value); setStatus(undefined); }}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            onPress={() => void savePreference()}
            className={`mt-3 min-h-11 justify-center items-center rounded-lg ${canSave ? "bg-primary" : "bg-background"}`}
          >
            <Text className={`font-semibold ${canSave ? "text-white" : "text-muted"}`}>
              {updatePreference.isPending ? labels.saving : labels.save}
            </Text>
          </TouchableOpacity>
        </>
      )}
      {status && <Text accessibilityLiveRegion="polite" className="text-xs text-foreground mt-2">{labels[status]}</Text>}
    </View>
  );
}
