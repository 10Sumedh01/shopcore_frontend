import { router } from "expo-router";
import { Text, View } from "react-native";
import { ActionButton, Heading, Page } from "../components/ui";
import { formatINR, decimalToScaled } from "../money";
import { useShop } from "../store";

export default function SuccessScreen() {
  const { placedOrder, palette } = useShop();
  return (
    <Page>
      <View style={{ alignItems: "center", paddingVertical: 25, gap: 10 }}>
        <Text style={{ fontSize: 48, color: palette.primary }}>✓</Text>
        <Heading title="Order placed!" subtitle="Thanks for shopping with us." />
      </View>
      {placedOrder ? (
        <View style={{ backgroundColor: palette.card, borderColor: palette.line, borderWidth: 1, borderRadius: 14, padding: 16, gap: 8 }}>
          <Text style={{ color: palette.muted }}>Order number</Text>
          <Text style={{ color: palette.dark, fontWeight: "800", fontSize: 18 }}>#{placedOrder.id}</Text>
          <Text style={{ color: palette.muted }}>Total</Text>
          <Text style={{ color: palette.dark, fontWeight: "800", fontSize: 19 }}>
            {formatINR(decimalToScaled(placedOrder.total, 2) ?? 0n)}
          </Text>
          <Text style={{ color: palette.muted }}>Delivery: {placedOrder.delivery_mode === "EXPRESS" ? "Express" : "Standard"}</Text>
        </View>
      ) : (
        <Text style={{ color: palette.muted, textAlign: "center" }}>Your order was placed. Sign in to view its status in your order history.</Text>
      )}
      <ActionButton label="Continue shopping" onPress={() => router.replace("/(tabs)")} />
      <ActionButton label="View orders" secondary onPress={() => router.replace("/orders")} />
    </Page>
  );
}
