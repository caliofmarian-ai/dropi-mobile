import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEMO_KEY, TOKEN_KEY } from "../dropi-session-storage";

export async function getTrpcAuthHeaders(): Promise<Record<string, string>> {
  try {
    const [[, token], [, demo]] = await AsyncStorage.multiGet([TOKEN_KEY, DEMO_KEY]);
    return token && demo !== "true" ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    // Cookie-only OAuth and public requests also work when browser storage is unavailable.
    return {};
  }
}
