import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import {
  ActionButton, EmptyState, ErrorNotice, Heading, MinimumOrderProgress, Page, QuantityControl,
} from "../../components/ui";
import {
  cartSubtotalCents, decimalToScaled, formatINR, formatQuantity, lineTotalCents,
} from "../../money";
import { useShop } from "../../store";

export default function BasketScreen() {
  const {
    cart, cartSubtotal, cartReady, branding, palette, adjustQuantity, setQuantity,
    removeFromCart, refreshBranding, refreshCart, setError, error,
  } = useShop();
  const minimumOrder = decimalToScaled(branding.min_order_value, 2);

  async function continueCheckout() {
    try {
      const [currentBranding, refreshedCart] = await Promise.all([refreshBranding(), refreshCart()]);
      if (!refreshedCart) return;
      const minimum = decimalToScaled(currentBranding.min_order_value, 2);
      const subtotal = cartSubtotalCents(refreshedCart);
      if (minimum === null || subtotal === null) {
        setError("The minimum order value couldn't be checked. Please try again.");
        return;
      }
      if (subtotal < minimum) {
        setError(`Add ${formatINR(minimum - subtotal)} more to meet the ${formatINR(minimum)} minimum order.`);
        return;
      }
      router.push("/checkout");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The minimum order value couldn't be checked.");
    }
  }

  return (
    <Page>
      <Heading title="Your basket" subtitle={`${cart.length} ${cart.length === 1 ? "item" : "items"}`} />
      {error ? <ErrorNotice text={error} onDismiss={() => setError("")} /> : null}
      {!cartReady ? <Text style={{ color: palette.muted }}>Loading your saved basket…</Text> : cart.length === 0 ? (
        <EmptyState
          title="Your basket is empty"
          text="Add a few favourites and they’ll be waiting here."
          action={<ActionButton label="Browse products" onPress={() => router.replace("/(tabs)")} />}
        />
      ) : (
        <>
          {cart.map((item) => {
            const lineTotal = lineTotalCents(item.product.price, item.quantity);
            return (
              <View key={item.product.id} style={{ borderBottomWidth: 1, borderColor: palette.line, paddingVertical: 13, gap: 8 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.ink, fontWeight: "700", fontSize: 15 }}>{item.product.name}</Text>
                    <Text style={{ color: palette.muted, fontSize: 12 }}>{formatINR(decimalToScaled(item.product.price, 2) ?? 0n)} / {item.product.unit}</Text>
                  </View>
                  <Text style={{ color: palette.dark, fontWeight: "800" }}>{lineTotal === null ? "—" : formatINR(lineTotal)}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <QuantityControl
                    item={item}
                    editable
                    onQuantity={(value) => setQuantity(item.product.id, value)}
                    onAdjust={(direction) => {
                      const issue = adjustQuantity(item, direction);
                      if (issue) setError(issue);
                    }}
                  />
                  <Pressable onPress={() => removeFromCart(item.product.id)} accessibilityRole="button">
                    <Text style={{ color: palette.danger, fontWeight: "700", padding: 8 }}>Remove</Text>
                  </Pressable>
                </View>
                {!item.product.in_stock ? <Text style={{ color: palette.danger }}>This item is unavailable. Remove it to continue.</Text> : null}
                <Text style={{ color: palette.muted, fontSize: 11 }}>Quantity: {formatQuantity(item.quantity)} {item.product.unit}</Text>
              </View>
            );
          })}
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
            <Text style={{ color: palette.ink, fontWeight: "700" }}>Subtotal</Text>
            <Text style={{ color: palette.dark, fontWeight: "800" }}>{cartSubtotal === null ? "—" : formatINR(cartSubtotal)}</Text>
          </View>
          <MinimumOrderProgress subtotal={cartSubtotal} minimum={minimumOrder} />
          <Text style={{ color: palette.muted, fontSize: 12 }}>Delivery fee is calculated from your delivery option.</Text>
          <ActionButton label="Continue to delivery" onPress={() => void continueCheckout()} />
        </>
      )}
    </Page>
  );
}
