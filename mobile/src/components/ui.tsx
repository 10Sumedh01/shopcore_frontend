import { router, usePathname } from "expo-router";
import { useState, type ReactNode } from "react";
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { addWishlistItem, removeWishlistItem } from "../api";
import { formatINR, formatQuantity, decimalToScaled } from "../money";
import { useShop } from "../store";
import type { CustomerAddress, CustomerAddressInput, Product } from "../types";

export function Page({ children }: { children: ReactNode }) {
  const { palette } = useShop();
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: palette.background }}>
      <ScrollView
        contentContainerStyle={[styles.page, { backgroundColor: palette.background }]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  const { palette } = useShop();
  return (
    <View style={styles.heading}>
      <Text style={[styles.title, { color: palette.dark }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function MinimumOrderProgress({
  subtotal,
  minimum,
}: {
  subtotal: bigint | null;
  minimum: bigint | null;
}) {
  const { palette } = useShop();
  const remaining = subtotal !== null && minimum !== null && subtotal < minimum
    ? minimum - subtotal
    : 0n;
  const progress = subtotal === null || minimum === null || minimum <= 0n
    ? 0
    : Math.min(100, Number((subtotal * 100n) / minimum));

  return (
    <View style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: palette.line, borderRadius: 10, backgroundColor: palette.card }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        <Text style={{ color: palette.muted, fontSize: 12 }}>Minimum order</Text>
        <Text style={{ color: palette.dark, fontSize: 12, fontWeight: "800" }}>
          {minimum === null ? "Unavailable" : formatINR(minimum)}
        </Text>
      </View>
      <View style={{ height: 6, overflow: "hidden", borderRadius: 999, backgroundColor: palette.line }}>
        <View style={{ width: `${progress}%`, height: "100%", borderRadius: 999, backgroundColor: palette.primary }} />
      </View>
      <Text style={{ color: palette.muted, fontSize: 12 }}>
        {minimum === null
          ? "The minimum order value is unavailable."
          : subtotal === null
            ? "Review basket quantities to see your progress."
            : remaining > 0n
              ? `Add ${formatINR(remaining)} more to continue.`
              : "Minimum order reached."}
      </Text>
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const { palette } = useShop();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? palette.card : palette.primary,
          borderColor: palette.primary,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text style={{ color: secondary ? palette.primary : "#fff", fontSize: 14, fontWeight: "700" }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  secureTextEntry = false,
  multiline = false,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "phone-pad" | "number-pad" | "decimal-pad";
  secureTextEntry?: boolean;
  multiline?: boolean;
  maxLength?: number;
}) {
  const { palette } = useShop();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: palette.dark }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="sentences"
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder ?? label}
        placeholderTextColor={palette.muted}
        secureTextEntry={secureTextEntry}
        style={[
          styles.input,
          multiline && styles.multiline,
          { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink },
        ]}
        value={value}
      />
    </View>
  );
}

export function ErrorNotice({ text, onDismiss }: { text: string; onDismiss?: () => void }) {
  const { palette } = useShop();
  return (
    <View accessibilityRole="alert" style={styles.error}>
      <Text style={{ color: palette.danger, flex: 1 }}>{text}</Text>
      {onDismiss ? <Pressable onPress={onDismiss}><Text style={{ color: palette.danger }}>×</Text></Pressable> : null}
    </View>
  );
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  const { palette } = useShop();
  return (
    <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.line }]}>
      <Text style={[styles.sectionTitle, { color: palette.dark }]}>{title}</Text>
      <Text style={{ color: palette.muted, textAlign: "center", lineHeight: 20 }}>{text}</Text>
      {action}
    </View>
  );
}

export function ProductTile({ product }: { product: Product }) {
  const { palette, cart, customer, wishlist, setWishlist, addToCart, adjustQuantity, setQuantity, setError, setNotice } = useShop();
  const pathname = usePathname();
  const item = cart.find((entry) => entry.product.id === product.id);
  const saved = wishlist.some((entry) => entry.product.id === product.id);
  const image = product.images?.slice().sort((a, b) => a.sort_order - b.sort_order)[0];

  function toggleWishlist() {
    if (!customer) {
      router.push({
        pathname: "/login",
        params: { returnTo: pathname, productId: String(product.id) },
      });
      return;
    }
    if (saved) {
      removeWishlistItem(product.id)
        .then(() => {
          setWishlist(wishlist.filter((entry) => entry.product.id !== product.id));
          setNotice("Removed from your wishlist.");
        })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Wishlist update failed."));
    } else {
      addWishlistItem(product.id)
        .then((result) => {
          setWishlist([...wishlist.filter((entry) => entry.product.id !== product.id), result]);
          setNotice("Saved to your wishlist.");
        })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Wishlist update failed."));
    }
  }

  return (
    <View style={[styles.productCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: "/product/[id]", params: { id: String(product.id) } })}
      >
        {image ? (
          <Image
            accessibilityLabel={image.alt_text || product.name}
            resizeMode="contain"
            source={{ uri: image.image }}
            style={styles.productImage}
          />
        ) : (
          <View style={[styles.productImage, styles.imagePlaceholder, { backgroundColor: palette.primary + "12" }]}>
            <Text style={{ color: palette.muted, fontSize: 11 }}>Image coming soon</Text>
          </View>
        )}
        <Text numberOfLines={2} style={[styles.productName, { color: palette.ink }]}>{product.name}</Text>
        <Text style={{ color: palette.muted, fontSize: 11 }}>{product.unit}</Text>
        <Text style={[styles.price, { color: palette.dark }]}>{formatINR(decimalToScaled(product.price, 2) ?? 0n)}</Text>
        <Text style={{ color: product.in_stock ? palette.primary : palette.danger, fontSize: 10, fontWeight: "700" }}>
          {product.in_stock ? `${formatQuantity(product.stock)} available` : "Sold out"}
        </Text>
      </Pressable>
      <View style={styles.cardActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          onPress={toggleWishlist}
          style={[styles.heart, { borderColor: palette.line }]}
        >
          <Text style={{ color: saved ? palette.danger : palette.muted, fontSize: 18 }}>{saved ? "♥" : "♡"}</Text>
        </Pressable>
        {item ? (
          <QuantityControl
            item={item}
            onQuantity={(value) => setQuantity(product.id, value)}
            onAdjust={(direction) => {
              const issue = adjustQuantity(item, direction);
              if (issue) setNotice(issue);
            }}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={!product.in_stock}
            onPress={() => {
              const issue = addToCart(product);
              if (issue) setNotice(issue);
              else setNotice(`${product.name} added to your basket.`);
            }}
            style={[styles.addButton, { backgroundColor: palette.primary, opacity: product.in_stock ? 1 : 0.5 }]}
          >
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>＋ Add</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function QuantityControl({
  item,
  onQuantity,
  onAdjust,
  editable = false,
}: {
  item: { product: Product; quantity: string };
  onQuantity: (value: string) => void;
  onAdjust: (direction: -1 | 1) => void;
  editable?: boolean;
}) {
  const { palette } = useShop();
  return (
    <View style={[styles.quantity, { borderColor: palette.line }]}>
      <Pressable accessibilityLabel={`Decrease ${item.product.name}`} onPress={() => onAdjust(-1)} style={styles.quantityButton}>
        <Text style={{ color: palette.primary, fontSize: 18 }}>−</Text>
      </Pressable>
      {editable ? (
        <TextInput
          accessibilityLabel={`Quantity of ${item.product.name}`}
          keyboardType="decimal-pad"
          onChangeText={onQuantity}
          style={[styles.quantityInput, { color: palette.ink }]}
          value={item.quantity}
        />
      ) : <Text style={[styles.quantityText, { color: palette.ink }]}>{formatQuantity(item.quantity)}</Text>}
      <Pressable accessibilityLabel={`Increase ${item.product.name}`} onPress={() => onAdjust(1)} style={styles.quantityButton}>
        <Text style={{ color: palette.primary, fontSize: 17 }}>＋</Text>
      </Pressable>
    </View>
  );
}

export function AddressForm({
  value,
  onChange,
}: {
  value: CustomerAddressInput;
  onChange: (field: keyof Omit<CustomerAddressInput, "is_default">, text: string) => void;
}) {
  const fields: { key: keyof Omit<CustomerAddressInput, "is_default">; label: string; keyboard?: "default" | "number-pad" }[] = [
    { key: "label", label: "Address label" },
    { key: "apartment_name", label: "Apartment / building" },
    { key: "tower", label: "Tower" },
    { key: "flat", label: "Flat / unit" },
    { key: "address_line1", label: "Street address" },
    { key: "locality", label: "Locality" },
    { key: "city", label: "City" },
    { key: "state", label: "State" },
    { key: "postal_code", label: "Postal code", keyboard: "number-pad" },
    { key: "landmark", label: "Landmark (optional)" },
    { key: "delivery_instructions", label: "Delivery instructions (optional)" },
  ];
  return (
    <>
      {fields.map((field) => (
        <TextField
          key={field.key}
          label={field.label}
          value={value[field.key]}
          onChangeText={(text) => onChange(field.key, text)}
          keyboardType={field.keyboard}
          multiline={field.key === "delivery_instructions"}
          maxLength={field.key === "postal_code" ? 12 : undefined}
        />
      ))}
    </>
  );
}

export function AddressSummary({ address }: { address: Partial<CustomerAddressInput | CustomerAddress> }) {
  const { palette } = useShop();
  return (
    <View style={[styles.addressSummary, { backgroundColor: palette.background }]}>
      {address.label ? <Text style={[styles.addressName, { color: palette.dark }]}>{address.label}</Text> : null}
      {addressLines(address).map((line) => <Text key={line} style={{ color: palette.muted, fontSize: 11, lineHeight: 17 }}>{line}</Text>)}
      {address.delivery_instructions ? <Text style={{ color: palette.muted, fontSize: 11 }}>Note: {address.delivery_instructions}</Text> : null}
    </View>
  );
}

export function addressLines(address: Partial<CustomerAddressInput | CustomerAddress>) {
  return [
    [address.apartment_name, address.tower, address.flat].filter(Boolean).join(", "),
    address.address_line1,
    [address.locality, address.city, address.state, address.postal_code].filter(Boolean).join(", "),
    address.landmark ? `Near ${address.landmark}` : "",
  ].filter(Boolean);
}

export function deliveryAddress(address: CustomerAddressInput): Omit<CustomerAddressInput, "is_default"> {
  const {
    label,
    apartment_name,
    tower,
    flat,
    address_line1,
    locality,
    city,
    state,
    postal_code,
    landmark,
    delivery_instructions,
  } = address;
  return {
    label,
    apartment_name,
    tower,
    flat,
    address_line1,
    locality,
    city,
    state,
    postal_code,
    landmark,
    delivery_instructions,
  };
}

export function ProductGallery({ product }: { product: Product }) {
  const { palette } = useShop();
  const { width } = useWindowDimensions();
  const images = product.images?.slice().sort((a, b) => a.sort_order - b.sort_order) ?? [];
  const [imageIndex, setImageIndex] = useState(0);

  return (
    <View style={[styles.gallery, { backgroundColor: palette.primary + "12" }]}>
      {images.length ? (
        <>
          <FlatList
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            data={images}
            keyExtractor={(item) => String(item.id)}
            onMomentumScrollEnd={(event) => {
              const pageWidth = event.nativeEvent.layoutMeasurement.width;
              if (pageWidth > 0) setImageIndex(Math.round(event.nativeEvent.contentOffset.x / pageWidth));
            }}
            renderItem={({ item }) => (
              <Image
                source={{ uri: item.image }}
                accessibilityLabel={item.alt_text || product.name}
                resizeMode="contain"
                style={{ width: width - 32, height: 280 }}
              />
            )}
          />
          {images.length > 1 ? (
            <View style={styles.dots}>
              {images.map((image, index) => (
                <View key={image.id} style={[styles.dot, { backgroundColor: index === imageIndex ? palette.primary : "#a8b7ab" }]} />
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <View style={styles.placeholder}>
          <Text style={{ color: palette.muted }}>Product image coming soon</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 32, gap: 14 },
  heading: { gap: 5, marginBottom: 2 },
  title: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { fontSize: 13, lineHeight: 19 },
  button: { minHeight: 45, borderWidth: 1, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 15, paddingVertical: 10 },
  field: { gap: 6, marginBottom: 10 },
  label: { fontSize: 12, fontWeight: "700" },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, fontSize: 14 },
  multiline: { minHeight: 76, paddingTop: 10, textAlignVertical: "top" },
  error: { borderWidth: 1, borderColor: "#efd4ce", borderRadius: 10, padding: 12, backgroundColor: "#fff1ee", flexDirection: "row", alignItems: "center", gap: 7 },
  empty: { borderWidth: 1, borderRadius: 14, padding: 20, alignItems: "center", gap: 12 },
  sectionTitle: { fontSize: 17, fontWeight: "800" },
  productCard: { width: "48.5%", borderWidth: 1, borderRadius: 14, padding: 10, gap: 6 },
  productImage: { width: "100%", height: 122, borderRadius: 9, backgroundColor: "#f5f7f4" },
  imagePlaceholder: { alignItems: "center", justifyContent: "center" },
  productName: { minHeight: 34, fontSize: 13, fontWeight: "700" },
  price: { marginTop: 3, fontSize: 15, fontWeight: "800" },
  cardActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, marginTop: 4 },
  heart: { width: 33, height: 33, borderWidth: 1, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  addButton: { minHeight: 34, borderRadius: 8, justifyContent: "center", alignItems: "center", paddingHorizontal: 10 },
  quantity: { minHeight: 34, flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 9 },
  quantityButton: { width: 28, height: 32, alignItems: "center", justifyContent: "center" },
  quantityText: { minWidth: 22, textAlign: "center", fontSize: 12, fontWeight: "700" },
  quantityInput: { width: 42, textAlign: "center", fontSize: 12, paddingHorizontal: 2 },
  addressSummary: { padding: 12, borderRadius: 9, gap: 4 },
  addressName: { fontSize: 12, fontWeight: "700" },
  gallery: { height: 280, borderRadius: 15, overflow: "hidden" },
  dots: { position: "absolute", bottom: 10, alignSelf: "center", flexDirection: "row", gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center" },
});
