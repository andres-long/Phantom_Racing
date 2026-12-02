import React, { useEffect, useState } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts, Orbitron_500Medium, Orbitron_700Bold, Orbitron_900Black } from "@expo-google-fonts/orbitron";
import { Montserrat_300Light, Montserrat_500Medium, Montserrat_600SemiBold } from "@expo-google-fonts/montserrat";
import { BlackOpsOne_400Regular } from "@expo-google-fonts/black-ops-one";
import { applyTheme, ThemeName } from "./src/theme";
import { THEME_KEY } from "./src/themeChoice";
// Registers the background-location TaskManager task (see the file for
// why this has to happen at module scope) as soon as the JS bundle loads --
// this import is the only thing this file needs from it.
import "./src/backgroundLocation";

export default function App() {
  // Every look's fonts (headings, buttons, HUD numbers) have to finish
  // loading before any screen renders with them, or text briefly flashes in
  // the system font and reflows. Bundled local fonts, so this is quick.
  const [fontsLoaded] = useFonts({
    Orbitron_500Medium,
    Orbitron_700Bold,
    Orbitron_900Black,
    Montserrat_300Light,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    BlackOpsOne_400Regular,
  });

  // The look you picked (tron / agent / offroad) has to be in place before
  // any screen loads: screens read the colours and fonts when they load.
  // So the screens are only loaded (required) once it's applied.
  const [Root, setRoot] = useState<React.ComponentType | null>(null);
  useEffect(() => {
    (async () => {
      let theme: ThemeName = "tron";
      try {
        const saved = await AsyncStorage.getItem(THEME_KEY);
        if (saved === "agent" || saved === "offroad" || saved === "tron") theme = saved;
      } catch {}
      applyTheme(theme);
      const { UserProvider } = require("./src/context/UserContext");
      const AppNavigator = require("./src/navigation/AppNavigator").default;
      setRoot(() => () => (
        <UserProvider>
          <StatusBar style="light" />
          <AppNavigator />
        </UserProvider>
      ));
    })();
  }, []);

  if (!fontsLoaded || !Root) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#9aa4b0" size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: "#06070a", alignItems: "center", justifyContent: "center" },
});
