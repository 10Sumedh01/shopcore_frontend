import { router } from "expo-router";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { createOrder } from "../api";
import {
  ActionButton, AddressSummary, deliveryAddress, ErrorNotice, Heading, MinimumOrderProgress, Page,
} from "../components/ui";
import { cartSubtotalCents, decimalToScaled, formatINR, lineTotalCents } from "../money";
import { useShop } from "../store";

export default function ReviewScreen() {
  const {
    cart, cartSubtotal, branding, customer, addresses, checkoutAddressId, checkoutAddress,
    checkoutName, checkoutPhone, deliveryMode, saveAddressAsDefault, palette,
    draftOrder, setDraftOrder, setOrderItems, refreshBranding, refreshCart,
  } = useShop();
  const [busy, setBusy] = useState(false);
  const [error, setLocalError] = useState("");
  const lock = useRef(false);
  const savedAddress = addresses.find((address) => address.id === checkoutAddressId);
  const address = savedAddress ?? checkoutAddress;
  const minimumOrder = decimalToScaled(branding.min_order_value, 2);

  async function placeOrder() {
    if (draftOrder) {
      router.replace("/confirming");
      return;
    }
    if (lock.current || !cart.length) return;
    lock.current = true;
    setBusy(true);
    setLocalError("");
    try {
      const refreshedCart = await refreshCart();
      if (!refreshedCart) {
        setLocalError("Review your basket; product availability has changed.");
        return;
      }
      const currentBranding = await refreshBranding();
      const minimum = decimalToScaled(currentBranding.min_order_value, 2);
      const subtotal = cartSubtotalCents(refreshedCart);
      if (minimum === null || subtotal === null) {
        setLocalError("The minimum order value couldn't be checked. Please try again.");
        return;
      }
      if (subtotal < minimum) {
        setLocalError(`Add ${formatINR(minimum - subtotal)} more to meet the ${formatINR(minimum)} minimum order.`);
        return;
      }
      const order = await createOrder(
        customer?.phone ?? checkoutPhone,
        customer?.name ?? checkoutName,
        deliveryMode,
        refreshedCart,
        savedAddress
          ? { address_id: savedAddress.id }
          : {
              delivery_address: deliveryAddress(checkoutAddress),
              save_address_as_default: Boolean(customer && saveAddressAsDefault),
            },
      );
      setDraftOrder(order);
      setOrderItems(refreshedCart);
      router.replace("/confirming");
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Your order couldn't be prepared.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Page>
      <Heading title="Review your order" subtitle="Check your items and delivery details before placing." />
      {error ? <ErrorNotice text={error} /> : null}
      {!cart.length ? <Text style={{ color: palette.muted }}>Your basket is empty.</Text> : (
        <>
          {cart.map((item) => {
            const total = lineTotalCents(item.product.price, item.quantity);
            return (
              <View key={item.product.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderColor: palette.line }}>
                <Text style={{ color: palette.ink, flex: 1 }}>{item.quantity} × {item.product.name}</Text>
                <Text style={{ color: palette.dark, fontWeight: "700" }}>{total === null ? "—" : formatINR(total)}</Text>
              </View>
            );
          })}
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8 }}>
            <Text style={{ color: palette.ink, fontWeight: "800" }}>Items subtotal</Text>
            <Text style={{ color: palette.dark, fontWeight: "800" }}>{cartSubtotal === null ? "—" : formatINR(cartSubtotal)}</Text>
          </View>
          <MinimumOrderProgress subtotal={cartSubtotal} minimum={minimumOrder} />
          <View style={{ gap: 6 }}>
            <Text style={{ color: palette.dark, fontSize: 16, fontWeight: "800" }}>Delivering to {customer?.name || checkoutName}</Text>
            <Text style={{ color: palette.muted }}>{customer?.phone || checkoutPhone}</Text>
            <AddressSummary address={address} />
          </View>
          <Text style={{ color: palette.muted }}>Delivery: {deliveryMode === "STANDARD" ? "Standard" : "Express"} · Final delivery fee is confirmed by the shop.</Text>
          {error ? <ErrorNotice text={error} /> : null}
          <ActionButton
            label={busy ? "Preparing order…" : draftOrder ? "Continue order confirmation" : "Place order"}
            disabled={busy}
            onPress={() => void placeOrder()}
          />
          <ActionButton label="Edit delivery details" secondary disabled={busy} onPress={() => router.back()} />
        </>
      )}
    </Page>
  );
}
