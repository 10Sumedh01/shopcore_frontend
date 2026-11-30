import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  ActionButton, AddressForm, AddressSummary, EmptyState, ErrorNotice, Heading, MinimumOrderProgress, Page, ProductTile, TextField,
} from "../components/ui";
import { cartSubtotalCents, decimalToScaled, formatINR } from "../money";
import { useShop } from "../store";

export default function CheckoutScreen() {
  const params = useLocalSearchParams<{ addressId?: string }>();
  const {
    customer, addresses, cart, cartSubtotal, branding, palette, refreshBranding,
    refreshCart,
    checkoutAddressId, setCheckoutAddressId,
    checkoutAddress, setCheckoutAddress, checkoutName, setCheckoutName,
    checkoutPhone, setCheckoutPhone, deliveryMode, setDeliveryMode,
    saveAddressAsDefault, setSaveAddressAsDefault, wishlist,
  } = useShop();
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [error, setError] = useState("");
  const minimumOrder = decimalToScaled(branding.min_order_value, 2);

  const defaultAddress = addresses.find((address) => address.is_default) ?? addresses[0];
  const selectedAddressId = params.addressId
    ? Number(params.addressId)
    : checkoutAddressId ?? defaultAddress?.id ?? null;
  const selectedAddress = addresses.find((address) => address.id === selectedAddressId);

  function updateAddress(field: keyof Omit<typeof checkoutAddress, "is_default">, text: string) {
    setCheckoutAddress({ ...checkoutAddress, [field]: text });
  }

  async function continueToReview() {
    setError("");
    if (!cart.length) {
      setError("Add products to your basket before checkout.");
      return;
    }
    if (!checkoutName.trim() || checkoutPhone.replace(/\D/g, "").length < 10) {
      setError("Enter your name and a valid phone number.");
      return;
    }
    if (useNewAddress || !selectedAddress) {
      const required = [
        checkoutAddress.address_line1,
        checkoutAddress.locality,
        checkoutAddress.city,
        checkoutAddress.state,
        checkoutAddress.postal_code,
      ];
      if (required.some((value) => !value.trim())) {
        setError("Complete the street address, locality, city, state and postal code.");
        return;
      }
    } else {
      setCheckoutAddressId(selectedAddress.id);
    }
    try {
      const [currentBranding, refreshedCart] = await Promise.all([refreshBranding(), refreshCart()]);
      if (!refreshedCart) {
        setError("Review your basket; product availability has changed.");
        return;
      }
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The minimum order value couldn't be checked.");
      return;
    }
    router.push("/review");
  }

  return (
    <Page>
      <Heading title="Delivery details" subtitle="Choose where and how you'd like your order delivered." />
      {error ? <ErrorNotice text={error} /> : null}
      {cart.length > 0 ? <MinimumOrderProgress subtotal={cartSubtotal} minimum={minimumOrder} /> : null}
      {customer && wishlist.length ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.dark, fontSize: 17, fontWeight: "800" }}>Add from your wishlist</Text>
              <Text style={{ color: palette.muted, fontSize: 12 }}>Add saved items to this basket before checkout.</Text>
            </View>
            <Pressable onPress={() => router.push("/wishlist")} accessibilityRole="button">
              <Text style={{ color: palette.primary, fontWeight: "700" }}>View all</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
            {wishlist.slice(0, 4).map((item) => <ProductTile key={item.id} product={item.product} />)}
          </View>
        </View>
      ) : null}
      {!cart.length ? (
        <EmptyState title="Basket is empty" text="Add products before starting checkout." action={<ActionButton label="Browse products" onPress={() => router.replace("/(tabs)")} />} />
      ) : (
        <>
          {!customer ? (
            <>
              <Text style={{ color: palette.muted }}>You can check out without an account. Sign in later to save addresses and track your orders.</Text>
              <TextField label="Your name" value={checkoutName} onChangeText={setCheckoutName} />
              <TextField label="Phone number" value={checkoutPhone} onChangeText={setCheckoutPhone} keyboardType="phone-pad" maxLength={16} />
            </>
          ) : null}
          {customer && addresses.length ? (
            <>
              <Text style={{ color: palette.dark, fontSize: 16, fontWeight: "800" }}>Delivery address</Text>
              {addresses.map((address) => (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: !useNewAddress && checkoutAddressId === address.id }}
                  key={address.id}
                  onPress={() => { setCheckoutAddressId(address.id); setUseNewAddress(false); }}
                  style={{
                    borderWidth: 2,
                    borderColor: !useNewAddress && checkoutAddressId === address.id ? palette.primary : palette.line,
                    borderRadius: 12,
                    padding: 4,
                  }}
                >
                  <AddressSummary address={address} />
                </Pressable>
              ))}
              <ActionButton label="Manage saved addresses" secondary onPress={() => router.push({ pathname: "/addresses", params: { returnTo: "/checkout" } })} />
              <Pressable onPress={() => setUseNewAddress(true)} accessibilityRole="button">
                <Text style={{ color: palette.primary, fontWeight: "700" }}>＋ Deliver to a new address</Text>
              </Pressable>
            </>
          ) : null}
          {useNewAddress || !customer || !selectedAddress ? (
            <>
              {customer && addresses.length ? <Text style={{ color: palette.dark, fontSize: 16, fontWeight: "800" }}>New delivery address</Text> : null}
              <AddressForm value={checkoutAddress} onChange={updateAddress} />
              {customer ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: saveAddressAsDefault }}
                  onPress={() => setSaveAddressAsDefault(!saveAddressAsDefault)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 5 }}
                >
                  <Text style={{ color: palette.primary, fontSize: 18 }}>{saveAddressAsDefault ? "☑" : "☐"}</Text>
                  <Text style={{ color: palette.ink }}>Save as my default address</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
          <View style={{ gap: 8 }}>
            <Text style={{ color: palette.dark, fontSize: 16, fontWeight: "800" }}>Delivery speed</Text>
            {(["STANDARD", "EXPRESS"] as const).map((mode) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: deliveryMode === mode }}
                key={mode}
                onPress={() => setDeliveryMode(mode)}
                style={{
                  borderWidth: 1,
                  borderColor: deliveryMode === mode ? palette.primary : palette.line,
                  borderRadius: 10,
                  padding: 12,
                  backgroundColor: deliveryMode === mode ? palette.primary + "12" : palette.card,
                }}
              >
                <Text style={{ color: palette.ink, fontWeight: "700" }}>{mode === "STANDARD" ? "Standard delivery" : "Express delivery"}</Text>
              </Pressable>
            ))}
          </View>
          <ActionButton label="Review order" onPress={() => void continueToReview()} />
          <ActionButton label="Back to basket" secondary onPress={() => router.back()} />
        </>
      )}
    </Page>
  );
}
