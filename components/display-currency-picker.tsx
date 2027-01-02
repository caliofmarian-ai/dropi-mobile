import { Text, TouchableOpacity, View } from "react-native";
import { FIAT_CURRENCIES, suggestsPhilippinePeso, type FiatCurrency } from "@/shared/fiat-currency";
import { DISPLAY_CURRENCY_LABELS, type ProfileLanguage } from "@/shared/profile-language";

export function DisplayCurrencyPicker({
  value,
  onChange,
  disabled = false,
  language = "en",
}: {
  value: FiatCurrency | null;
  onChange: (value: FiatCurrency | null) => void;
  disabled?: boolean;
  language?: ProfileLanguage;
}) {
  const labels = DISPLAY_CURRENCY_LABELS[language];
  const suggestPeso = suggestsPhilippinePeso(Intl.DateTimeFormat().resolvedOptions().locale);

  return (
    <View>
      <Text className="text-sm font-medium text-foreground">{labels.title}</Text>
      <Text className="text-xs text-muted mt-1">{labels.priceExplanation}</Text>
      {suggestPeso && <Text className="text-xs text-muted mt-1">{labels.suggestedPeso}</Text>}
      <FiatCurrencyChoices
        label={labels.title}
        language={language}
        value={value}
        onChange={onChange}
        disabled={disabled}
        allowNoPreference
      />
    </View>
  );
}

export function FiatCurrencyChoices({
  label,
  value,
  onChange,
  disabled,
  allowNoPreference = false,
  language = "en",
}: {
  label: string;
  value: FiatCurrency | null;
  onChange: (value: FiatCurrency | null) => void;
  disabled: boolean;
  allowNoPreference?: boolean;
  language?: ProfileLanguage;
}) {
  const labels = DISPLAY_CURRENCY_LABELS[language];
  const choices = allowNoPreference
    ? [...FIAT_CURRENCIES, { code: null, name: labels.noPreference }]
    : FIAT_CURRENCIES;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2 mt-2">
      {choices.map(({ code, name }) => {
        const selected = code === value;
        const accessibleName = code ? `${labels.names?.[code] ?? name} (${code})` : name;
        return (
          <TouchableOpacity
            key={code ?? "none"}
            accessibilityRole="radio"
            accessibilityLabel={accessibleName}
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
