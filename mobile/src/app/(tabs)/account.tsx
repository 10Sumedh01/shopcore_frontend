import { router } from "expo-router";
import { Text, View } from "react-native";
import { ActionButton, EmptyState, ErrorNotice, Heading, Page } from "../../components/ui";
import { useShop } from "../../store";

export default function AccountScreen() {
  const { customer, palette, error, setError } = useShop();

  return (
    <Page>
      <Heading title="Your account" subtitle="Manage your Shopcore profile and orders." />
      {error ? <ErrorNotice text={error} onDismiss={() => setError("")} /> : null}
      {customer ? (
        <>
          <View style={{ backgroundColor: palette.card, borderColor: palette.line, borderWidth: 1, borderRadius: 14, padding: 16, gap: 5 }}>
            <Text style={{ color: palette.dark, fontSize: 18, fontWeight: "800" }}>{customer.name || "Welcome back"}</Text>
            <Text style={{ color: palette.muted }}>{customer.phone}</Text>
          </View>
          <ActionButton label="My orders" secondary onPress={() => router.push("/orders")} />
          <ActionButton label="Saved addresses" secondary onPress={() => router.push("/addresses")} />
          <ActionButton label="Wishlist" secondary onPress={() => router.push("/wishlist")} />
          <ActionButton label="Sign out" onPress={() => router.push("/logout")} />
        </>
      ) : (
        <EmptyState
          title="Sign in to Shopcore"
          text="Track orders, manage addresses and keep your wishlist synced."
          action={<ActionButton label="Sign in with phone" onPress={() => router.push("/login")} />}
        />
      )}
    </Page>
  );
}
