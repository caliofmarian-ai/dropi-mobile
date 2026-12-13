import { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Image, type ImageSource } from "expo-image";

export function MarketplaceProductPhoto({ source, label, height = 152 }: { source: ImageSource; label: string; height?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <View className="bg-background rounded-xl overflow-hidden" style={{ height }}>
      {failed ? (
        <TouchableOpacity accessibilityRole="button" className="flex-1 items-center justify-center" onPress={() => setFailed(false)}>
          <Text className="text-sm text-muted">Photo unavailable</Text>
          <Text className="text-sm font-semibold text-primary">Retry photo</Text>
        </TouchableOpacity>
      ) : (
        <Image source={source} accessibilityLabel={label} accessible contentFit="contain"
          cachePolicy="none" style={{ width: "100%", height: "100%" }} onError={() => setFailed(true)} />
      )}
    </View>
  );
}
