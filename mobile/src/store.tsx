import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  fetchAddresses,
  fetchBranding,
  fetchOrders,
  fetchProducts,
  fetchProfile,
  fetchWishlist,
  isProductMatchList,
} from "./api";
import {
  cartSubtotalCents,
  decimalToScaled,
  formatScaled,
} from "./money";
import { DEFAULT_BRANDING, paletteFor, type Palette } from "./theme";
import type {
  CartItem,
  CustomerAddress,
  CustomerAddressInput,
  CustomerOrder,
  CustomerProfile,
  OrderResponse,
  Product,
  ShopBranding,
  WishlistItem,
} from "./types";

const CART_STORAGE_KEY = "shopcore-mobile-cart-v1";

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

type StoreValue = {
  branding: ShopBranding;
  refreshBranding: () => Promise<ShopBranding>;
  palette: Palette;
  customer: CustomerProfile | null;
  setCustomer: (customer: CustomerProfile | null) => void;
  addresses: CustomerAddress[];
  setAddresses: (addresses: CustomerAddress[]) => void;
  orders: CustomerOrder[];
  setOrders: (orders: CustomerOrder[]) => void;
  wishlist: WishlistItem[];
  setWishlist: (wishlist: WishlistItem[]) => void;
  accountLoading: boolean;
  cart: CartItem[];
  cartReady: boolean;
  clearCart: () => void;
  cartSubtotal: bigint | null;
  addToCart: (product: Product) => string | null;
  adjustQuantity: (item: CartItem, direction: -1 | 1) => string | null;
  setQuantity: (productId: number, quantity: string) => void;
  removeFromCart: (productId: number) => void;
  refreshCart: () => Promise<CartItem[] | null>;
  draftOrder: OrderResponse | null;
  setDraftOrder: (order: OrderResponse | null) => void;
  placedOrder: OrderResponse | null;
  setPlacedOrder: (order: OrderResponse | null) => void;
  orderItems: CartItem[];
  setOrderItems: (items: CartItem[]) => void;
  checkoutAddressId: number | null;
  setCheckoutAddressId: (id: number | null) => void;
  checkoutAddress: CustomerAddressInput;
  setCheckoutAddress: (address: CustomerAddressInput) => void;
  checkoutName: string;
  setCheckoutName: (name: string) => void;
  checkoutPhone: string;
  setCheckoutPhone: (phone: string) => void;
  deliveryMode: "STANDARD" | "EXPRESS";
  setDeliveryMode: (mode: "STANDARD" | "EXPRESS") => void;
  saveAddressAsDefault: boolean;
  setSaveAddressAsDefault: (value: boolean) => void;
  error: string;
  setError: (message: string) => void;
  notice: string;
  setNotice: (message: string) => void;
  refreshAccount: () => Promise<void>;
};

const StoreContext = createContext<StoreValue | null>(null);

function validStoredCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is CartItem =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof item.quantity === "string" &&
      Boolean(item.product) &&
      typeof item.product.id === "number" &&
      typeof item.product.price === "string",
  );
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "The request couldn't be completed. Try again.";
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartReady, setCartReady] = useState(false);
  const [draftOrder, setDraftOrder] = useState<OrderResponse | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderResponse | null>(null);
  const [orderItems, setOrderItems] = useState<CartItem[]>([]);
  const [checkoutAddressId, setCheckoutAddressId] = useState<number | null>(null);
  const [checkoutAddress, setCheckoutAddress] = useState(EMPTY_ADDRESS);
  const [checkoutName, setCheckoutName] = useState("");
  const [checkoutPhone, setCheckoutPhone] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<"STANDARD" | "EXPRESS">("STANDARD");
  const [saveAddressAsDefault, setSaveAddressAsDefault] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const palette = useMemo(() => paletteFor(branding), [branding]);
  const cartSubtotal = useMemo(() => cartSubtotalCents(cart), [cart]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(CART_STORAGE_KEY)
      .then((stored) => {
        if (active && stored) setCart(validStoredCart(JSON.parse(stored)));
      })
      .catch(() => {
        if (active) setError("The saved basket couldn't be loaded from this device.");
      })
      .finally(() => {
        if (active) setCartReady(true);
      });

    const controller = new AbortController();
    fetchBranding(controller.signal)
      .then((shop) => {
        if (active) setBranding(shop);
      })
      .catch((cause: unknown) => {
        if (active && !controller.signal.aborted) setError(messageOf(cause));
      });
    fetchProfile(controller.signal)
      .then((profile) => {
        if (active) {
          setCustomer(profile);
          setAddresses(profile.addresses);
        }
      })
      .catch((cause: unknown) => {
        if (
          active &&
          !controller.signal.aborted &&
          !(cause instanceof ApiError && cause.status === 401)
        ) {
          setError(messageOf(cause));
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!cartReady) return;
    AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)).catch(() => {
      setError("Your basket couldn't be saved on this device.");
    });
  }, [cart, cartReady]);

  const refreshAccount = useCallback(async () => {
    if (!customer) return;
    setAccountLoading(true);
    try {
      const [savedAddresses, savedOrders, savedWishlist] = await Promise.all([
        fetchAddresses(),
        fetchOrders(),
        fetchWishlist(),
      ]);
      setAddresses(savedAddresses);
      setOrders(savedOrders);
      setWishlist(savedWishlist);
    } finally {
      setAccountLoading(false);
    }
  }, [customer]);

  const refreshBranding = async () => {
    const latest = await fetchBranding();
    setBranding(latest);
    return latest;
  };

  useEffect(() => {
    if (!customer) return;
    let active = true;
    const timer = setTimeout(() => {
      refreshAccount().catch((cause: unknown) => {
        if (active) setError(messageOf(cause));
      });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [customer, refreshAccount]);

  const changeCustomer = (next: CustomerProfile | null) => {
    setCustomer(next);
    if (!next || next.id !== customer?.id) {
      setAddresses(next?.addresses ?? []);
      setOrders([]);
      setWishlist([]);
      setAccountLoading(false);
      setCheckoutAddressId(null);
      setCheckoutAddress(EMPTY_ADDRESS);
      setCheckoutName(next?.name ?? "");
      setCheckoutPhone(next?.phone ?? "");
    }
  };

  const addToCart = (product: Product) => {
    if (!product.in_stock) return "This product is currently unavailable.";
    const existing = cart.find((item) => item.product.id === product.id);
    const quantity = existing ? decimalToScaled(existing.quantity, 3) ?? 0n : 0n;
    const stock = decimalToScaled(product.stock, 3) ?? 0n;
    if (quantity >= stock) return "This product is already at the available quantity.";
    const next = quantity + 1000n > stock ? stock : quantity + 1000n;
    const item = { product, quantity: formatScaled(next, 3) };
    setCart(existing
      ? cart.map((entry) => entry.product.id === product.id ? item : entry)
      : [...cart, item]);
    return null;
  };

  const adjustQuantity = (item: CartItem, direction: -1 | 1) => {
    const quantity = decimalToScaled(item.quantity, 3);
    if (quantity === null) return "Enter a valid quantity.";
    if (direction === -1 && quantity <= 1000n) {
      setCart((saved) => saved.filter((entry) => entry.product.id !== item.product.id));
      return null;
    }
    const next = quantity + BigInt(direction) * 1000n;
    const stock = decimalToScaled(item.product.stock, 3) ?? 0n;
    if (next > stock) return `Only ${item.product.stock} ${item.product.unit} available.`;
    setCart((saved) => saved.map((entry) =>
      entry.product.id === item.product.id ? { ...entry, quantity: formatScaled(next, 3) } : entry,
    ));
    return null;
  };

  const refreshCart = async () => {
    try {
      const response = await fetchProducts();
      const latest = new Map(
        (isProductMatchList(response) ? response.map((result) => result.product) : response)
          .map((product) => [product.id, product]),
      );
      let hasIssues = false;
      const refreshed = cart.map((item) => {
        const product = latest.get(item.product.id);
        const quantity = decimalToScaled(item.quantity, 3);
        const stock = product ? decimalToScaled(product.stock, 3) ?? 0n : 0n;
        if (!product || !product.in_stock || quantity === null || quantity <= 0n || quantity > stock) {
          hasIssues = true;
          return {
            ...item,
            product: product ?? { ...item.product, in_stock: false, stock: "0.000" },
          };
        }
        return { ...item, product };
      });
      setCart(refreshed);
      if (hasIssues) setError("Some products or quantities changed. Review your basket before checkout.");
      return hasIssues ? null : refreshed;
    } catch (cause) {
      setError(messageOf(cause));
      return null;
    }
  };

  const value: StoreValue = {
    branding,
    refreshBranding,
    palette,
    customer,
    setCustomer: changeCustomer,
    addresses,
    setAddresses,
    orders,
    setOrders,
    wishlist,
    setWishlist,
    accountLoading,
    cart,
    cartReady,
    clearCart: () => setCart([]),
    cartSubtotal,
    addToCart,
    adjustQuantity,
    setQuantity: (productId, quantity) => setCart((saved) => saved.map((item) =>
      item.product.id === productId ? { ...item, quantity } : item,
    )),
    removeFromCart: (productId) => setCart((saved) => saved.filter((item) => item.product.id !== productId)),
    refreshCart,
    draftOrder,
    setDraftOrder,
    placedOrder,
    setPlacedOrder,
    orderItems,
    setOrderItems,
    checkoutAddressId,
    setCheckoutAddressId,
    checkoutAddress,
    setCheckoutAddress,
    checkoutName,
    setCheckoutName,
    checkoutPhone,
    setCheckoutPhone,
    deliveryMode,
    setDeliveryMode,
    saveAddressAsDefault,
    setSaveAddressAsDefault,
    error,
    setError,
    notice,
    setNotice,
    refreshAccount,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useShop() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useShop must be used inside StoreProvider.");
  return value;
}
