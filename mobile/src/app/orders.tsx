import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { ActionButton, EmptyState, ErrorNotice, Heading, Page } from "../components/ui";
import { formatINR, decimalToScaled } from "../money";
import { useShop } from "../store";

export default function OrdersScreen() {
  const { customer, orders, accountLoading, refreshAccount, palette } = useShop();
  const [error, setError] = useState("");

  return (
    <Page>
      <Heading title="My orders" subtitle="Your recent Shopcore purchases." />
      {error ? <ErrorNotice text={error} /> : null}
      {!customer ? (
        <EmptyState title="Sign in to view orders" text="Order history is linked to your phone account." action={<ActionButton label="Sign in" onPress={() => router.push({ pathname: "/login", params: { returnTo: "/orders" } })} />} />
      ) : (
        <>
          <ActionButton
            label={accountLoading ? "Refreshing…" : "Refresh orders"}
            secondary
            disabled={accountLoading}
            onPress={() => refreshAccount().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Orders couldn't be loaded."))}
          />
          {accountLoading ? <Text style={{ color: palette.muted }}>Loading your orders…</Text> : orders.length ? (
            orders.map((order) => (
              <View key={order.id} style={{ backgroundColor: palette.card, borderColor: palette.line, borderWidth: 1, borderRadius: 13, padding: 14, gap: 7 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
                  <Text style={{ color: palette.dark, fontSize: 16, fontWeight: "800" }}>Order #{order.id}</Text>
                  <Text style={{ color: palette.primary, fontSize: 12, fontWeight: "700" }}>{order.status.replaceAll("_", " ")}</Text>
                </View>
                <Text style={{ color: palette.muted, fontSize: 12 }}>{new Date(order.created_at).toLocaleString()}</Text>
                {order.items.map((item, index) => (
                  <Text key={`${item.product_id}-${index}`} style={{ color: palette.ink, fontSize: 12 }}>{item.qty} × {item.product_name}</Text>
                ))}
                <Text style={{ color: palette.dark, fontWeight: "800" }}>
                  Total {formatINR(decimalToScaled(order.total, 2) ?? 0n)}
                </Text>
              </View>
            ))
          ) : (
            <EmptyState title="No orders yet" text="Your placed orders will show up here." action={<ActionButton label="Shop now" onPress={() => router.replace("/(tabs)")} />} />
          )}
        </>
      )}
    </Page>
  );
}
