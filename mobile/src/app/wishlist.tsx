import { router } from "expo-router";
import { View } from "react-native";
import { ActionButton, EmptyState, Heading, Page, ProductTile } from "../components/ui";
import { useShop } from "../store";

export default function WishlistScreen() {
  const { customer, wishlist } = useShop();

  return (
    <Page>
      <Heading title="Wishlist" subtitle="Products you've saved for later." />
      {!customer ? (
        <EmptyState title="Sign in to view your wishlist" text="Your saved products sync with your account." action={<ActionButton label="Sign in" onPress={() => router.push({ pathname: "/login", params: { returnTo: "/wishlist" } })} />} />
      ) : wishlist.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
          {wishlist.map((item) => <ProductTile key={item.id} product={item.product} />)}
        </View>
      ) : (
        <EmptyState title="Nothing saved yet" text="Tap the heart on a product to add it to your wishlist." action={<ActionButton label="Browse products" onPress={() => router.replace("/(tabs)")} />} />
      )}
    </Page>
  );
}
