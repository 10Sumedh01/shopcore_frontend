import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { addWishlistItem, requestOtp, verifyOtp } from "../api";
import { ActionButton, ErrorNotice, Heading, Page, TextField } from "../components/ui";
import { formatPhoneInput } from "../money";
import { useShop } from "../store";

export default function LoginScreen() {
  const params = useLocalSearchParams<{ returnTo?: string; productId?: string }>();
  const { palette, setCustomer, wishlist, setWishlist, setError } = useShop();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");

  async function sendCode() {
    setBusy(true);
    setFormError("");
    try {
      const response = await requestOtp(phone);
      setMessage(response.detail);
      setStep("otp");
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "The code couldn't be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function signIn() {
    setBusy(true);
    setFormError("");
    try {
      const response = await verifyOtp(phone, code);
      setCustomer(response.customer);
      if (params.productId) {
        try {
          const saved = await addWishlistItem(Number(params.productId));
          setWishlist([...wishlist.filter((item) => item.product.id !== saved.product.id), saved]);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "The product couldn't be saved to your wishlist.");
        }
      }
      const destination = params.returnTo?.startsWith("/") ? params.returnTo : "/(tabs)/account";
      router.replace(destination as Href);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <Heading title="Sign in" subtitle="Use your phone number to access your Shopcore account." />
      {formError ? <ErrorNotice text={formError} /> : null}
      {step === "phone" ? (
        <>
          <TextField
            label="Phone number"
            value={phone}
            onChangeText={(value) => setPhone(formatPhoneInput(value))}
            placeholder="+91 98765 43210"
            keyboardType="phone-pad"
            maxLength={16}
          />
          <ActionButton label={busy ? "Sending…" : "Send one-time code"} disabled={busy || phone.length < 10} onPress={() => void sendCode()} />
        </>
      ) : (
        <>
          <Text style={{ color: palette.muted, lineHeight: 20 }}>{message}</Text>
          <TextField label="One-time code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} />
          <ActionButton label={busy ? "Verifying…" : "Verify and continue"} disabled={busy || code.length < 4} onPress={() => void signIn()} />
          <ActionButton label="Use a different number" secondary disabled={busy} onPress={() => { setStep("phone"); setCode(""); setMessage(""); }} />
        </>
      )}
      <ActionButton label="Continue browsing" secondary onPress={() => router.back()} />
      <Text style={{ color: palette.muted, fontSize: 11, textAlign: "center" }}>
        If one-time codes are unavailable, the shop will show the API error instead of claiming the message was sent.
      </Text>
    </Page>
  );
}
