import { Text, TouchableOpacity, View } from "react-native";
import { FIAT_CURRENCIES, suggestsPhilippinePeso, type FiatCurrency } from "@/shared/fiat-currency";

export function DisplayCurrencyPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: FiatCurrency | null;
  onChange: (value: FiatCurrency | null) => void;
  disabled?: boolean;
}) {
  const suggestPeso = suggestsPhilippinePeso(Intl.DateTimeFormat().resolvedOptions().locale);

  return (
    <View>
      <Text className="text-sm font-medium text-foreground">Display currency</Text>
      <Text className="text-xs text-muted mt-1">Prices show the seller’s original currency. Currency conversion is unavailable.</Text>
      {suggestPeso && <Text className="text-xs text-muted mt-1">Suggested for your device region: PHP.</Text>}
      <FiatCurrencyChoices label="Display currency" value={value} onChange={onChange} disabled={disabled} allowNoPreference />
    </View>
  );
}

export function FiatCurrencyChoices({
  label,
  value,
  onChange,
  disabled,
  allowNoPreference = false,
}: {
  label: string;
  value: FiatCurrency | null;
  onChange: (value: FiatCurrency | null) => void;
  disabled: boolean;
  allowNoPreference?: boolean;
}) {
  const choices = allowNoPreference
    ? [...FIAT_CURRENCIES, { code: null, name: "No preference" }]
    : FIAT_CURRENCIES;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2 mt-2">
      {choices.map(({ code, name }) => {
        const selected = code === value;
        return (
          <TouchableOpacity
            key={code ?? "none"}
            accessibilityRole="radio"
            accessibilityLabel={code ? `${name} (${code})` : name}
            accessibilityState={{ checked: selected, disabled }}
            aria-checked={selected}
            className={`min-h-11 justify-center rounded-lg border px-3 ${selected ? "border-primary bg-primary/10" : "border-border bg-surface"}`}
            disabled={disabled}
            onPress={() => onChange(code)}
          >
            <Text className="text-sm font-medium text-foreground">
              {selected ? "✓ " : ""}{code ?? name}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
