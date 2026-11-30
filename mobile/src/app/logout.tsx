import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { logout } from "../api";
import { ActionButton, ErrorNotice, Heading, Page } from "../components/ui";
import { useShop } from "../store";

export default function LogoutScreen() {
  const { setCustomer, palette } = useShop();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    logout()
      .then(() => {
        if (active) {
          setCustomer(null);
          router.replace("/(tabs)/account");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Sign out failed.");
      });
    return () => { active = false; };
  }, [setCustomer]);

  return (
    <Page>
      <Heading title={error ? "Couldn't sign out" : "Signing out"} />
      {error ? <ErrorNotice text={error} /> : <ActivityIndicator color={palette.primary} />}
      {error ? <ActionButton label="Back to account" onPress={() => router.replace("/(tabs)/account")} /> : null}
    </Page>
  );
}
