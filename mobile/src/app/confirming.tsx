import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { confirmOrder } from "../api";
import { ActionButton, ErrorNotice, Heading, Page } from "../components/ui";
import { useShop } from "../store";

export default function ConfirmingScreen() {
  const { draftOrder, setDraftOrder, setPlacedOrder, clearCart, palette } = useShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  const confirm = useCallback(async () => {
    if (!draftOrder || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const placed = await confirmOrder(draftOrder.id, draftOrder.public_token);
      setPlacedOrder(placed);
      setDraftOrder(null);
      clearCart();
      router.replace("/success");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order confirmation couldn't be completed.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [draftOrder, clearCart, setDraftOrder, setPlacedOrder]);

  useEffect(() => {
    if (!draftOrder) return;
    const timer = setTimeout(() => void confirm(), 0);
    return () => clearTimeout(timer);
  }, [confirm, draftOrder]);

  return (
    <Page>
      <Heading title={error ? "Order not confirmed yet" : "Placing your order"} subtitle="We're securely confirming your order with the shop." />
      {busy ? <ActivityIndicator size="large" color={palette.primary} /> : null}
      {error ? (
        <>
          <ErrorNotice text={error} />
          <Text style={{ color: palette.muted }}>Your basket and order details are kept so you can retry safely.</Text>
          <ActionButton label={busy ? "Retrying…" : "Retry confirmation"} disabled={busy || !draftOrder} onPress={() => void confirm()} />
        </>
      ) : null}
      {!draftOrder && !busy && !error ? (
        <ActionButton label="Return to shop" onPress={() => router.replace("/(tabs)")} />
      ) : null}
    </Page>
  );
}
