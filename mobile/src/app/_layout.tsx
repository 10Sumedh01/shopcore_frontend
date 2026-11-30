import { Stack } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StoreProvider, useShop } from "../store";

function AppStack() {
  const { palette } = useShop();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.background },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <AppStack />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
