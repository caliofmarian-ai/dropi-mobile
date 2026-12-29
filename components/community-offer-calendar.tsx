import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import {
  communityOfferCalendarWeeks,
  communityOfferExpiryOn,
  isSelectableCommunityOfferExpiry,
  latestCommunityOfferExpiryDay,
} from "@/lib/community-offer-expiry";

const weekdays = Array.from({ length: 7 }, (_, index) =>
  new Date(2024, 0, 1 + index, 12).toLocaleDateString(undefined, { weekday: "narrow" }),
);

type Props = {
  now: Date;
  selectedExpiry: Date | null;
  locked: boolean;
  onSelect: (expiry: Date) => void;
};

function firstOfMonth(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1, 12);
}

export function CommunityOfferCalendar({ now, selectedExpiry, locked, onSelect }: Props) {
  const colors = useColors();
  const [month, setMonth] = useState(() => firstOfMonth(
    isSelectableCommunityOfferExpiry(selectedExpiry, now) ? selectedExpiry : now,
  ));
  const currentMonth = firstOfMonth(now);
  const lastMonth = firstOfMonth(latestCommunityOfferExpiryDay());
  const visibleMonth = month < currentMonth ? currentMonth : month;
  const canGoBack = visibleMonth > currentMonth;
  const canGoForward = visibleMonth < lastMonth;
  const previousDisabled = locked || !canGoBack;
  const nextDisabled = locked || !canGoForward;

  return (
    <View style={[styles.calendar, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          accessibilityState={{ disabled: previousDisabled }}
          disabled={previousDisabled}
          onPress={() => setMonth(firstOfMonth(visibleMonth, -1))}
          style={[styles.arrow, previousDisabled && styles.disabled]}
        >
          <Text style={{ color: colors.primary, fontSize: 24 }}>‹</Text>
        </TouchableOpacity>
        <Text accessibilityLiveRegion="polite" style={[styles.month, { color: colors.foreground }]}>
          {visibleMonth.toLocaleDateString(undefined, { calendar: "gregory", month: "long", year: "numeric" })}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{ disabled: nextDisabled }}
          disabled={nextDisabled}
          onPress={() => setMonth(firstOfMonth(visibleMonth, 1))}
          style={[styles.arrow, nextDisabled && styles.disabled]}
        >
          <Text style={{ color: colors.primary, fontSize: 24 }}>›</Text>
        </TouchableOpacity>
      </View>
      {canGoBack && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: locked }}
          disabled={locked}
          onPress={() => setMonth(currentMonth)}
          style={[styles.currentMonth, locked && styles.disabled]}
        >
          <Text style={{ color: colors.primary, fontWeight: "600" }}>Go to current month</Text>
        </TouchableOpacity>
      )}
      <View style={styles.week}>
        {weekdays.map((label, index) => (
          <Text key={index} style={[styles.column, styles.weekday, { color: colors.muted }]}>{label}</Text>
        ))}
      </View>
      {communityOfferCalendarWeeks(visibleMonth).map((week, row) => (
        <View key={row} style={styles.week}>
          {week.map((day, column) => {
            if (!day) return <View key={column} style={styles.column} />;

            const expiry = communityOfferExpiryOn(day);
            const selectable = isSelectableCommunityOfferExpiry(expiry, now);
            const disabled = locked || !selectable;
            const selected = selectable && selectedExpiry?.toDateString() === day.toDateString();
            return (
              <TouchableOpacity
                key={column}
                accessibilityRole="button"
                accessibilityLabel={day.toLocaleDateString(undefined, { calendar: "gregory", dateStyle: "full" })}
                aria-pressed={selected}
                accessibilityState={{ disabled, selected }}
                disabled={disabled}
                onPress={() => {
                  if (!locked && isSelectableCommunityOfferExpiry(expiry, new Date())) onSelect(expiry);
                }}
                style={[
                  styles.column,
                  styles.day,
                  selected && { backgroundColor: colors.primary },
                  disabled && styles.disabled,
                ]}
              >
                <Text style={{ color: selected ? "#fff" : colors.foreground }}>{day.getDate().toLocaleString()}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { marginTop: 6, borderRadius: 10, padding: 6 },
  header: { flexDirection: "row", alignItems: "center" },
  arrow: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  currentMonth: { minHeight: 44, alignSelf: "center", justifyContent: "center" },
  disabled: { opacity: 0.4 },
  month: { flex: 1, textAlign: "center", fontWeight: "700" },
  week: { flexDirection: "row" },
  column: { flex: 1 },
  weekday: { textAlign: "center", paddingVertical: 4 },
  day: { minHeight: 44, borderRadius: 8, alignItems: "center", justifyContent: "center" },
});
