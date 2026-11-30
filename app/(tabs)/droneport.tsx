import { Text, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";

export default function DronePortScreen() {
  return (
    <ScreenContainer className="px-4 pt-4">
      <Text accessibilityRole="header" className="mb-4 text-2xl font-bold text-foreground">
        Logistics Network
      </Text>

      {/* Replace this state with authorized data and actions from the fleet registry (#258/#259). */}
      <View className="rounded-xl border border-warning/30 bg-warning/10 p-4">
        <Text accessibilityRole="header" className="mb-2 text-base font-semibold text-foreground">
          Live network unavailable
        </Text>
        <Text className="text-sm leading-6 text-muted">
          DronePorts, vehicle depots and transfer hubs will appear when live station and fleet data
          are available.
        </Text>
        <Text className="mt-2 text-sm leading-6 text-muted">
          Dispatch, transfers and maintenance scheduling are currently unavailable.
        </Text>
      </View>
    </ScreenContainer>
  );
}
