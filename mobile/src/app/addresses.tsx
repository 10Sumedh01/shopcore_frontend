import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { createAddress, deleteAddress, updateAddress } from "../api";
import {
  ActionButton, AddressForm, AddressSummary, EmptyState, ErrorNotice, Heading, Page,
} from "../components/ui";
import type { CustomerAddress, CustomerAddressInput } from "../types";
import { useShop } from "../store";

const EMPTY_ADDRESS: CustomerAddressInput = {
  label: "Home",
  apartment_name: "",
  tower: "",
  flat: "",
  address_line1: "",
  locality: "",
  city: "",
  state: "",
  postal_code: "",
  landmark: "",
  delivery_instructions: "",
  is_default: false,
};

function addressInput(address: CustomerAddress): CustomerAddressInput {
  const { id: _id, ...input } = address;
  return input;
}

export default function AddressesScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { customer, addresses, setAddresses, palette } = useShop();
  const [form, setForm] = useState<CustomerAddressInput | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function finishSelection(addressId: number) {
    if (returnTo === "/checkout") {
      router.replace({ pathname: "/checkout", params: { addressId: String(addressId) } });
    } else {
      setForm(null);
      setEditingId(null);
    }
  }

  async function save() {
    if (!form || busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = editingId === null
        ? await createAddress(form)
        : await updateAddress(editingId, form);
      setAddresses([
        ...addresses.filter((address) => address.id !== saved.id && !(saved.is_default && address.is_default)),
        saved,
      ]);
      finishSelection(saved.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Address couldn't be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(addressId: number) {
    setError("");
    try {
      await deleteAddress(addressId);
      setAddresses(addresses.filter((address) => address.id !== addressId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Address couldn't be deleted.");
    }
  }

  if (!customer) {
    return (
      <Page>
        <Heading title="Saved addresses" />
        <EmptyState title="Sign in required" text="Sign in to manage your saved delivery addresses." action={<ActionButton label="Sign in" onPress={() => router.push({ pathname: "/login", params: { returnTo: "/addresses" } })} />} />
      </Page>
    );
  }

  return (
    <Page>
      <Heading title="Saved addresses" subtitle="Manage where your orders are delivered." />
      {error ? <ErrorNotice text={error} /> : null}
      {!form ? (
        <>
          {addresses.map((address) => (
            <View key={address.id} style={{ borderWidth: 1, borderColor: palette.line, backgroundColor: palette.card, borderRadius: 13, padding: 8, gap: 7 }}>
              <AddressSummary address={address} />
              {address.is_default ? <Text style={{ color: palette.primary, fontSize: 11, fontWeight: "700" }}>DEFAULT ADDRESS</Text> : null}
              {returnTo === "/checkout" ? <ActionButton label="Deliver here" onPress={() => finishSelection(address.id)} /> : null}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><ActionButton label="Edit" secondary onPress={() => { setEditingId(address.id); setForm(addressInput(address)); }} /></View>
                <View style={{ flex: 1 }}><ActionButton label="Delete" secondary onPress={() => void remove(address.id)} /></View>
              </View>
            </View>
          ))}
          {!addresses.length ? <EmptyState title="No saved addresses" text="Add an address to speed up checkout." /> : null}
          <ActionButton label="＋ Add address" onPress={() => { setEditingId(null); setForm({ ...EMPTY_ADDRESS }); }} />
          <ActionButton label="Back" secondary onPress={() => router.back()} />
        </>
      ) : (
        <>
          <Heading title={editingId === null ? "Add an address" : "Edit address"} />
          <AddressForm
            value={form}
            onChange={(field, text) => setForm({ ...form, [field]: text })}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: form.is_default }}
            onPress={() => setForm({ ...form, is_default: !form.is_default })}
            style={{ flexDirection: "row", alignItems: "center", gap: 9 }}
          >
            <Text style={{ color: palette.primary, fontSize: 18 }}>{form.is_default ? "☑" : "☐"}</Text>
            <Text style={{ color: palette.ink }}>Set as default address</Text>
          </Pressable>
          <ActionButton label={busy ? "Saving…" : "Save address"} disabled={busy} onPress={() => void save()} />
          <ActionButton label="Cancel" secondary disabled={busy} onPress={() => { setForm(null); setEditingId(null); }} />
        </>
      )}
    </Page>
  );
}
