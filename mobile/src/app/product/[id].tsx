import { useLocalSearchParams, router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { fetchProduct } from "../../api";
import { ActionButton, ErrorNotice, Heading, Page, ProductGallery, QuantityControl } from "../../components/ui";
import { formatINR, formatQuantity, decimalToScaled } from "../../money";
import { useShop } from "../../store";
import type { Product } from "../../types";

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette, cart, addToCart, adjustQuantity, setQuantity, notice, setNotice } = useShop();
  const productId = Number(id);
  const [result, setResult] = useState<{ id: number; product?: Product; error?: string } | null>(null);
  const currentResult = result?.id === productId ? result : null;
  const product = currentResult?.product ?? null;
  const error = currentResult?.error ?? "";
  const loading = currentResult === null;
  const item = cart.find((entry) => entry.product.id === productId);

  useEffect(() => {
    const controller = new AbortController();
    fetchProduct(productId, controller.signal)
      .then((loadedProduct) => setResult({ id: productId, product: loadedProduct }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            id: productId,
            error: cause instanceof Error ? cause.message : "Product couldn't be loaded.",
          });
        }
      })
    return () => controller.abort();
  }, [productId]);

  function addProduct() {
    if (!product) return;
    const issue = addToCart(product);
    if (issue) setNotice(issue);
    else setNotice(`${product.name} added to your basket.`);
  }

  return (
    <Page>
      <Pressable onPress={() => router.back()} accessibilityRole="button">
        <Text style={{ color: palette.primary, fontWeight: "700" }}>‹  Back to shop</Text>
      </Pressable>
      {notice ? (
        <Pressable onPress={() => setNotice("")} style={{ backgroundColor: palette.accent, borderRadius: 9, padding: 11 }}>
          <Text style={{ color: palette.dark, fontWeight: "700" }}>✓ {notice}  ×</Text>
        </Pressable>
      ) : null}
      {error ? <ErrorNotice text={error} /> : null}
      {loading ? <ActivityIndicator color={palette.primary} /> : product ? (
        <>
          <ProductGallery key={product.id} product={product} />
          <Heading title={product.name} subtitle={product.unit} />
          <Text style={{ color: palette.dark, fontSize: 22, fontWeight: "800" }}>
            {formatINR(decimalToScaled(product.price, 2) ?? 0n)}
          </Text>
          <Text style={{ color: product.in_stock ? palette.primary : palette.danger, fontWeight: "700" }}>
            {product.in_stock ? `${formatQuantity(product.stock)} ${product.unit} available` : "Currently unavailable"}
          </Text>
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
            <ActionButton label="Add to basket" disabled={!product.in_stock} onPress={addProduct} />
          )}
          {product.description ? (
            <View style={{ gap: 7, paddingTop: 7 }}>
              <Text style={{ color: palette.dark, fontWeight: "800", fontSize: 17 }}>About this product</Text>
              <Text style={{ color: palette.ink, lineHeight: 22 }}>{product.description}</Text>
            </View>
          ) : null}
          {product.nutrition_facts?.length ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: palette.dark, fontWeight: "800", fontSize: 17 }}>Nutrition information</Text>
              {product.nutrition_facts.slice().sort((a, b) => a.sort_order - b.sort_order).map((fact) => (
                <View key={fact.id} style={{ flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderColor: palette.line, paddingVertical: 7 }}>
                  <Text style={{ color: palette.ink }}>{fact.label}</Text>
                  <Text style={{ color: palette.muted }}>{fact.value}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
