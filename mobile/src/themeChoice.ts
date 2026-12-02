import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Expo from "expo";
import type { ThemeName } from "./theme";

export const THEME_KEY = "phantom.theme";

// Save the look and restart the app into it (screens read the colours and
// fonts when they load, so a restart is how it takes effect everywhere).
export async function chooseTheme(name: ThemeName) {
  try {
    await AsyncStorage.setItem(THEME_KEY, name);
  } catch {
    Alert.alert("Couldn't save that look", "Try again.");
    return;
  }
  const reload = (Expo as any).reloadAppAsync as ((reason?: string) => Promise<void>) | undefined;
  if (reload) {
    try {
      await reload("Switching look");
      return;
    } catch {}
  }
  Alert.alert("Look saved", "Close and reopen Phantom Racing to switch to it.");
}
