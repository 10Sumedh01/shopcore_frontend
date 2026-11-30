import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Image, Pressable, Text, TextInput, View } from "react-native";
import { fetchProducts, isProductMatchList } from "../../api";
import { ActionButton, ErrorNotice, Heading, Page, ProductTile } from "../../components/ui";
import { useShop } from "../../store";
import type { Product } from "../../types";

export default function ShopScreen() {
  const { palette, branding, error, setError, notice, setNotice, wishlist } = useShop();
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestError, setRequestError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setRequestError("");
      fetchProducts(query, controller.signal)
        .then((result) => setProducts(isProductMatchList(result)
          ? result.map((match) => match.product)
          : result))
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            setRequestError(cause instanceof Error ? cause.message : "Products couldn't be loaded.");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <Page>
      {notice ? <Pressable onPress={() => setNotice("")}><Text style={{ color: palette.primary }}>{notice}  ×</Text></Pressable> : null}
      {error ? <ErrorNotice text={error} onDismiss={() => setError("")} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open wishlist, ${wishlist.length} saved products`}
        onPress={() => router.push("/wishlist")}
        style={{
          alignSelf: "flex-end",
          borderWidth: 1,
          borderColor: palette.line,
          borderRadius: 18,
          backgroundColor: palette.card,
          paddingHorizontal: 13,
          paddingVertical: 8,
        }}
      >
        <Text style={{ color: palette.primary, fontWeight: "700" }}>♡ Wishlist{wishlist.length ? ` · ${wishlist.length}` : ""}</Text>
      </Pressable>
      {branding.logo ? <Image accessibilityLabel={`${branding.shop_name} logo`} source={{ uri: branding.logo }} resizeMode="contain" style={{ width: 120, height: 48, alignSelf: "flex-start" }} /> : null}
      {requestError ? <ErrorNotice text={requestError} /> : null}
      <Heading
        title={`Fresh picks${branding.shop_name ? ` from ${branding.shop_name}` : ""}`}
        subtitle="Everyday essentials, delivered to your door."
      />
      <TextInput
        accessibilityLabel="Search products"
        onChangeText={setQuery}
        placeholder="Search products"
        placeholderTextColor={palette.muted}
        returnKeyType="search"
        style={{
          minHeight: 46,
          borderWidth: 1,
          borderColor: palette.line,
          borderRadius: 12,
          backgroundColor: palette.card,
          color: palette.ink,
          paddingHorizontal: 14,
          fontSize: 15,
        }}
        value={query}
      />
      {loading ? <ActivityIndicator color={palette.primary} /> : products.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
          {products.map((product) => <ProductTile key={product.id} product={product} />)}
        </View>
      ) : (
        <View style={{ alignItems: "center", gap: 12, paddingVertical: 36 }}>
          <Text style={{ color: palette.muted }}>No products match your search.</Text>
          {query ? <ActionButton label="Clear search" secondary onPress={() => setQuery("")} /> : null}
        </View>
      )}
      <Text style={{ color: palette.muted, fontSize: 11, textAlign: "center", marginTop: 8 }}>
        Product availability and prices are confirmed at checkout.
      </Text>
    </Page>
  );
}
