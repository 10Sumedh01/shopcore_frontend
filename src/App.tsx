import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
} from "react";
import {
  confirmOrder,
  createOrder,
  addWishlistProduct,
  ApiError,
  createCustomerAddress,
  deleteCustomerAddress,
  fetchCustomerAddresses,
  fetchCustomerOrders,
  fetchCustomerProfile,
  fetchProduct,
  fetchProducts,
  fetchShopBranding,
  fetchWishlist,
  isProductMatchList,
  logoutCustomer,
  requestOtp,
  removeWishlistProduct,
  updateCustomerAddress,
  updateCustomerProfile,
  verifyOtp,
  type ProductMatch,
} from "./api";
import {
  decimalToScaled,
  formatINR,
  formatPhoneInput,
  formatQuantity,
  formatScaled,
  lineTotalCents,
} from "./money";
import type {
  CartItem,
  CustomerAddress,
  CustomerAddressInput,
  CustomerOrder,
  CustomerProfile,
  DeliveryMode,
  OrderResponse,
  Product,
  ProductImage,
  ShopBranding,
  WishlistItem,
} from "./types";

type Step =
  | "shop"
  | "detail"
  | "cart"
  | "checkout"
  | "confirming"
  | "success"
  | "login"
  | "account"
  | "addresses"
  | "orders"
  | "wishlist";
type ProductCardData = { product: Product; matchedBy?: ProductMatch["matched_by"] };
type Toast = { id: number; message: string; tone: "success" | "info" };
type AddressTextField = Exclude<keyof CustomerAddressInput, "is_default">;

function getSavedStep(): Step {
  try {
    const saved = sessionStorage.getItem("shopcore-current-view");
    if (saved === "confirming") return "cart";
    if (saved === "success") return "shop";
    const validSteps: Step[] = [
      "shop",
      "detail",
      "cart",
      "checkout",
      "login",
      "account",
      "addresses",
      "orders",
      "wishlist",
    ];
    return validSteps.find((step) => step === saved) ?? "shop";
  } catch {
    return "shop";
  }
}

function getSavedProductId(): number | null {
  try {
    const productId = Number(sessionStorage.getItem("shopcore-current-product"));
    return Number.isSafeInteger(productId) && productId > 0 ? productId : null;
  } catch {
    return null;
  }
}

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

const DEMO_PRODUCT_IMAGES: ProductImage[] = [
  { id: -1, image: "/demo-images/demo-1.svg", alt_text: "Demo grocery illustration, basket and produce.", sort_order: 0 },
  { id: -2, image: "/demo-images/demo-2.svg", alt_text: "Demo grocery illustration, pantry pack and produce.", sort_order: 1 },
  { id: -3, image: "/demo-images/demo-3.svg", alt_text: "Demo grocery illustration, shopping bag and produce.", sort_order: 2 },
];

const CART_STORAGE_KEY = "shopcore-cart-v1";
const RELATED_PRODUCT_LIMIT = 6;
const PHONE_PATTERN = /^\+?[0-9]{7,15}$/;
const QUANTITY_PATTERN = /^\d+(?:\.\d{0,3})?$/;
const DEFAULT_BRANDING: ShopBranding = {
  shop_name: "Shopcore",
  primary_color: "#214e3c",
  dark_primary_color: "#193d2f",
  accent_color: "#d7ed9b",
  background_color: "#f7f8f4",
  logo: "",
  min_order_value: "100.00",
};

function validHexColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function darkenHexColor(value: string): string {
  const channels = [1, 3, 5].map((index) =>
    Math.round(parseInt(value.slice(index, index + 2), 16) * 0.78)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${channels.join("")}`;
}

function isProduct(value: unknown): value is Product {
  if (!value || typeof value !== "object") return false;
  const product = value as Partial<Product>;
  return (
    typeof product.id === "number" &&
    typeof product.name === "string" &&
    typeof product.unit === "string" &&
    typeof product.price === "string" &&
    typeof product.stock === "string" &&
    typeof product.in_stock === "boolean"
  );
}

function readCart(): CartItem[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter(
      (item): item is CartItem =>
        Boolean(item) &&
        typeof item === "object" &&
        isProduct(item.product) &&
        typeof item.quantity === "string" &&
        typeof item.requestedText === "string",
    );
  } catch {
    return [];
  }
}

function stockMilli(product: Product): bigint {
  return decimalToScaled(product.stock, 3) ?? 0n;
}

function quantityIssue(item: CartItem): string | null {
  if (!QUANTITY_PATTERN.test(item.quantity)) return "Enter a quantity with up to 3 decimals.";
  const quantity = decimalToScaled(item.quantity, 3);
  if (quantity === null || quantity <= 0n) return "Quantity must be greater than zero.";
  if (!item.product.in_stock || quantity > stockMilli(item.product))
    return "This quantity is no longer available. Update it or remove the item.";
  return null;
}

function calculateCartSubtotal(items: CartItem[]): bigint | null {
  let total = 0n;
  for (const item of items) {
    if (quantityIssue(item)) return null;
    const line = lineTotalCents(item.product.price, item.quantity);
    if (line === null) return null;
    total += line;
  }
  return total;
}

function formatPhoneError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "The request couldn't be completed. Please try again.";
}

function deliveryAddress(address: CustomerAddressInput): Omit<CustomerAddressInput, "is_default"> {
  return {
    label: address.label,
    apartment_name: address.apartment_name,
    tower: address.tower,
    flat: address.flat,
    address_line1: address.address_line1,
    locality: address.locality,
    city: address.city,
    state: address.state,
    postal_code: address.postal_code,
    landmark: address.landmark,
    delivery_instructions: address.delivery_instructions,
  };
}

function addressLines(address: Partial<CustomerAddressInput | CustomerAddress>) {
  return [
    [address.apartment_name, address.tower, address.flat].filter(Boolean).join(", "),
    address.address_line1,
    [address.locality, address.city, address.state, address.postal_code].filter(Boolean).join(", "),
    address.landmark ? `Near ${address.landmark}` : "",
  ].filter(Boolean);
}

function AddressFields({
  value,
  idPrefix,
  onChange,
}: {
  value: CustomerAddressInput;
  idPrefix: string;
  onChange: (field: AddressTextField, value: string) => void;
}) {
  const fields: { name: AddressTextField; label: string; required: boolean; maxLength: number }[] = [
    { name: "label", label: "Address label", required: true, maxLength: 40 },
    { name: "apartment_name", label: "Apartment / building", required: true, maxLength: 120 },
    { name: "tower", label: "Tower", required: false, maxLength: 40 },
    { name: "flat", label: "Flat / unit", required: true, maxLength: 40 },
    { name: "address_line1", label: "Street address", required: true, maxLength: 200 },
    { name: "locality", label: "Locality", required: true, maxLength: 120 },
    { name: "city", label: "City", required: true, maxLength: 100 },
    { name: "state", label: "State", required: true, maxLength: 100 },
    { name: "postal_code", label: "Postal code", required: true, maxLength: 12 },
    { name: "landmark", label: "Landmark (optional)", required: false, maxLength: 120 },
  ];

  return (
    <div className="address-fields">
      {fields.map((field) => (
        <label key={field.name} htmlFor={`${idPrefix}-${field.name}`}>
          {field.label}
          <input
            id={`${idPrefix}-${field.name}`}
            value={value[field.name]}
            onChange={(event) => onChange(field.name, event.target.value)}
            required={field.required}
            maxLength={field.maxLength}
            autoComplete={field.name === "postal_code" ? "postal-code" : undefined}
          />
        </label>
      ))}
      <label className="address-instructions" htmlFor={`${idPrefix}-delivery_instructions`}>
        Delivery instructions (optional)
        <textarea
          id={`${idPrefix}-delivery_instructions`}
          value={value.delivery_instructions}
          onChange={(event) => onChange("delivery_instructions", event.target.value)}
          maxLength={200}
          rows={3}
        />
      </label>
    </div>
  );
}

function productCards(response: Product[] | ProductMatch[]): ProductCardData[] {
  if (isProductMatchList(response)) {
    return response.map((result) => ({
      product: result.product,
      matchedBy: result.matched_by,
    }));
  }
  return response.map((product) => ({ product }));
}

function ProductGallery({
  product,
  variant = "card",
  onOpen,
}: {
  product: Product;
  variant?: "card" | "detail";
  onOpen?: () => void;
}) {
  const usingDemoImages = !product.images?.length;
  const images = [...(usingDemoImages ? DEMO_PRODUCT_IMAGES : product.images ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order);
  const [activeIndex, setActiveIndex] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [autoPaused, setAutoPaused] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const touchStart = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const activeImage: ProductImage | undefined = images[activeIndex];

  useEffect(() => {
    setActiveIndex(0);
  }, [product.id]);

  useEffect(() => {
    setImageFailed(false);
  }, [product.id, activeImage?.image]);

  useEffect(() => {
    if (variant !== "detail" || images.length < 2 || autoPaused) return;
    const interval = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % images.length);
      setImageFailed(false);
    }, 3500);
    return () => window.clearInterval(interval);
  }, [autoPaused, images.length, product.id, variant]);

  function showImage(index: number) {
    if (!images.length) return;
    setActiveIndex((index + images.length) % images.length);
    setImageFailed(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      showImage(activeIndex + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      showImage(activeIndex - 1);
    } else if (
      onOpen &&
      event.target === event.currentTarget &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      onOpen();
    }
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (touchStart.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStart.current;
    touchStart.current = null;
    if (Math.abs(distance) < 40) return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 400);
    showImage(activeIndex + (distance < 0 ? 1 : -1));
  }

  return (
    <div
      className={`product-gallery gallery-${variant}`}
      role="group"
      aria-label={`${product.name} product images`}
      aria-roledescription="carousel"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onTouchStart={(event) => {
        touchStart.current = event.touches[0].clientX;
      }}
      onTouchEnd={handleTouchEnd}
      onClick={() => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        onOpen?.();
      }}
    >
      {activeImage && !imageFailed ? (
        <img
          key={activeImage.id}
          className="gallery-image"
          src={new URL(activeImage.image, window.location.origin).toString()}
          alt={activeImage.alt_text || `${product.name}, image ${activeIndex + 1} of ${images.length}`}
          draggable={false}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div
          className="gallery-placeholder"
          role="img"
          aria-label={`${product.name}, no product image available`}
        >
          <span className="product-art-orbit" />
          <span className="product-art-mark">{product.name.slice(0, 1).toUpperCase()}</span>
          <span className="product-art-unit">{product.unit}</span>
        </div>
      )}
      {usingDemoImages && <span className="demo-image-tag">Demo images</span>}
      {images.length > 1 && (
        <>
          <button
            className="gallery-arrow gallery-previous"
            type="button"
            aria-label={`Previous ${product.name} image`}
            onClick={(event) => {
              event.stopPropagation();
              showImage(activeIndex - 1);
            }}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            className="gallery-arrow gallery-next"
            type="button"
            aria-label={`Next ${product.name} image`}
            onClick={(event) => {
              event.stopPropagation();
              showImage(activeIndex + 1);
            }}
          >
            <span aria-hidden="true">›</span>
          </button>
          {variant === "detail" && (
            <button
              className="gallery-autoplay-toggle"
              type="button"
              aria-label={autoPaused ? "Resume automatic image changes" : "Pause automatic image changes"}
              aria-pressed={autoPaused}
              onClick={(event) => {
                event.stopPropagation();
                setAutoPaused((paused) => !paused);
              }}
            >
              <Icon name={autoPaused ? "play" : "pause"} size={14} />
            </button>
          )}
        </>
      )}
      {images.length > 0 && (
        <span className="gallery-position" aria-live="polite">
          {activeIndex + 1} / {images.length}
        </span>
      )}
      {images.length > 1 && (
        <span className="gallery-dots" aria-label={`${images.length} images`}>
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              className={`gallery-dot ${index === activeIndex ? "active" : ""}`}
              aria-label={`Show image ${index + 1} of ${images.length}`}
              aria-pressed={index === activeIndex}
              onClick={(event) => {
                event.stopPropagation();
                showImage(index);
              }}
            />
          ))}
        </span>
      )}
      {onOpen && <span className="gallery-view-hint">View details</span>}
    </div>
  );
}

function Icon({
  name,
  size = 20,
}: {
  name:
    | "basket"
    | "search"
    | "arrow"
    | "plus"
    | "minus"
    | "check"
    | "leaf"
    | "close"
    | "pause"
    | "play"
    | "heart"
    | "user";
  size?: number;
}) {
  const paths: Record<typeof name, ReactNode> = {
    basket: (
      <>
        <path d="M3 9h18l-1.6 11H4.6L3 9Z" />
        <path d="m8 9 4-6 4 6M8 13v3m4-3v3m4-3v3" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
    plus: <path d="M12 5v14m-7-7h14" />,
    minus: <path d="M5 12h14" />,
    check: <path d="m5 12 4 4L19 6" />,
    leaf: <path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Zm-14 15 8-8" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    pause: <path d="M8 5v14m8-14v14" />,
    play: <path d="m7 4 13 8-13 8V4Z" />,
    heart: <path d="M20.8 8.7c0 5.5-8.8 11-8.8 11s-8.8-5.5-8.8-11A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.8 2.3Z" />,
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function BrandMark({ logo, iconSize = 22 }: { logo: string; iconSize?: number }) {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [logo]);

  if (logo && !logoFailed) {
    return (
      <span className="brand-mark has-logo">
        <img
          src={new URL(logo, window.location.origin).toString()}
          alt=""
          onError={() => setLogoFailed(true)}
        />
      </span>
    );
  }

  return <span className="brand-mark"><Icon name="basket" size={iconSize} /></span>;
}

function ProductTile({
  item,
  cartItem,
  isWishlisted,
  onAdd,
  onAdjust,
  onToggleWishlist,
  onOpen,
}: {
  item: ProductCardData;
  cartItem: CartItem | undefined;
  isWishlisted: boolean;
  onAdd: (product: Product) => boolean;
  onAdjust: (item: CartItem, direction: -1 | 1) => void;
  onToggleWishlist: (product: Product) => void;
  onOpen: (product: Product) => void;
}) {
  const [justAdded, setJustAdded] = useState(false);
  const { product, matchedBy } = item;

  useEffect(() => {
    if (!justAdded) return;
    const timeout = window.setTimeout(() => setJustAdded(false), 1300);
    return () => window.clearTimeout(timeout);
  }, [justAdded]);

  return (
    <article className={`product-card ${justAdded ? "added-feedback" : ""}`}>
      <ProductGallery product={product} onOpen={() => onOpen(product)} />
      <div className="product-content">
        <div className="product-heading">
          <div className="product-heading-copy">
            <div className="product-title-row">
            <h3>
              <button className="product-title-link" type="button" onClick={() => onOpen(product)}>
                {product.name}
              </button>
            </h3>
              <button
                className={`wishlist-toggle ${isWishlisted ? "is-wishlisted" : ""}`}
                type="button"
                aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
                aria-pressed={isWishlisted}
                onClick={() => onToggleWishlist(product)}
              >
                <Icon name="heart" size={16} />
              </button>
            </div>
            <p className="product-unit">Price per {product.unit}</p>
          </div>
          <span className={`stock-pill ${product.in_stock ? "available" : "unavailable"}`}>
            <span className="stock-dot" />
            {product.in_stock ? "In stock" : "Sold out"}
          </span>
        </div>
        {matchedBy && matchedBy !== "name" && (
          <p className="match-note">
            {matchedBy === "substitute" ? "Available alternative" : "Matched by another name"}
          </p>
        )}
        <div className="product-footer">
          <strong className="product-price">{formatINR(decimalToScaled(product.price, 2) ?? 0n)}</strong>
          {cartItem ? (
            <QuantityStepper
              product={product}
              quantity={cartItem.quantity}
              compact
              onDecrease={() => onAdjust(cartItem, -1)}
              onIncrease={() => onAdjust(cartItem, 1)}
            />
          ) : (
            <button
              className={`add-button ${justAdded ? "is-added" : ""}`}
              type="button"
              disabled={!product.in_stock}
              onClick={() => {
                if (onAdd(product)) setJustAdded(true);
              }}
              aria-label={`Add ${product.name} to basket`}
            >
              <Icon name="plus" size={17} />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function QuantityStepper({
  product,
  quantity,
  compact = false,
  onDecrease,
  onIncrease,
}: {
  product: Product;
  quantity: string;
  compact?: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  const scaledQuantity = decimalToScaled(quantity, 3);
  const atStockLimit =
    scaledQuantity === null || scaledQuantity >= stockMilli(product);

  return (
    <div
      className={`quantity-stepper ${compact ? "quantity-stepper-compact" : ""}`}
      role="group"
      aria-label={`Quantity of ${product.name} in basket`}
    >
      <button
        type="button"
        onClick={onDecrease}
        aria-label={`Remove one ${product.name} from basket`}
      >
        <Icon name="minus" size={compact ? 14 : 18} />
      </button>
      <span className="quantity-stepper-value" aria-live="polite">
        {formatQuantity(quantity)}
        {!compact && <small>in basket</small>}
      </span>
      <button
        type="button"
        onClick={onIncrease}
        disabled={atStockLimit}
        aria-label={`Add one more ${product.name} to basket`}
      >
        <Icon name="plus" size={compact ? 14 : 18} />
      </button>
    </div>
  );
}

function ProgressSteps({ active }: { active: number }) {
  const labels = ["Basket", "Your details", "Confirmation"];
  return (
    <ol className="progress-steps" aria-label="Checkout progress">
      {labels.map((label, index) => (
        <li
          className={`${index < active ? "complete" : ""} ${index === active ? "current" : ""}`}
          key={label}
          aria-current={index === active ? "step" : undefined}
        >
          <span className="progress-marker">
            {index < active ? <Icon name="check" size={14} /> : index + 1}
          </span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function MinimumOrderProgress({
  subtotal,
  minimum,
}: {
  subtotal: bigint | null;
  minimum: bigint | null;
}) {
  const remaining = subtotal !== null && minimum !== null && subtotal < minimum
    ? minimum - subtotal
    : 0n;
  const progress = subtotal === null || minimum === null || minimum <= 0n
    ? 0
    : Math.min(100, Number((subtotal * 100n) / minimum));

  return (
    <div className="minimum-order-progress" role="status" aria-live="polite">
      <div className="minimum-order-progress-heading">
        <span>Minimum order</span>
        <strong>{minimum === null ? "Unavailable" : formatINR(minimum)}</strong>
      </div>
      <div
        className="minimum-order-progress-track"
        role="progressbar"
        aria-label="Minimum order progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
      <p>
        {minimum === null
          ? "The minimum order value is unavailable."
          : subtotal === null
            ? "Review basket quantities to see your progress."
            : remaining > 0n
              ? `Add ${formatINR(remaining)} more to continue.`
              : "Minimum order reached."}
      </p>
    </div>
  );
}

function App() {
  const [branding, setBranding] = useState<ShopBranding>(DEFAULT_BRANDING);
  const [brandingError, setBrandingError] = useState("");
  const [step, setStep] = useState<Step>(getSavedStep);
  const [restoredProductId] = useState<number | null>(getSavedProductId);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<ProductCardData[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productError, setProductError] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [relatedProducts, setRelatedProducts] = useState<ProductCardData[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState("");
  const [cart, setCart] = useState<CartItem[]>(readCart);
  const [toast, setToast] = useState<Toast | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [confirmationError, setConfirmationError] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("STANDARD");
  const [submitting, setSubmitting] = useState(false);
  const [draftOrder, setDraftOrder] = useState<OrderResponse | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderResponse | null>(null);
  const [orderItems, setOrderItems] = useState<CartItem[]>([]);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [customerAddresses, setCustomerAddresses] = useState<CustomerAddress[]>([]);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [accountNotice, setAccountNotice] = useState("");
  const [loginPhone, setLoginPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [loginReturnStep, setLoginReturnStep] = useState<Step>("account");
  const [loginCancelStep, setLoginCancelStep] = useState<Step>("shop");
  const [pendingWishlistProduct, setPendingWishlistProduct] = useState<Product | null>(null);
  const [accountName, setAccountName] = useState("");
  const [addressForm, setAddressForm] = useState<CustomerAddressInput>(EMPTY_ADDRESS);
  const [editingAddressId, setEditingAddressId] = useState<number | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [checkoutAddressId, setCheckoutAddressId] = useState<number | null>(null);
  const [checkoutUsesNewAddress, setCheckoutUsesNewAddress] = useState(false);
  const [checkoutAddressForm, setCheckoutAddressForm] = useState<CustomerAddressInput>(EMPTY_ADDRESS);
  const [checkoutSaveAddressAsDefault, setCheckoutSaveAddressAsDefault] = useState(false);
  const [reviewingCheckout, setReviewingCheckout] = useState(false);
  const toastSequence = useRef(0);
  const submissionLock = useRef(false);
  const pageHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchShopBranding(controller.signal)
      .then((profile) => {
        setBranding(profile);
        setBrandingError("");
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setBrandingError(
            `Shop branding couldn't be loaded; showing defaults. ${
              error instanceof Error ? error.message : "Please check the server."
            }`,
          );
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const primary = validHexColor(branding.primary_color, DEFAULT_BRANDING.primary_color);
    const darkPrimary = validHexColor(
      branding.dark_primary_color,
      darkenHexColor(primary),
    );
    const accent = validHexColor(branding.accent_color, DEFAULT_BRANDING.accent_color);
    const background = validHexColor(
      branding.background_color,
      DEFAULT_BRANDING.background_color,
    );
    root.style.setProperty("--green", primary);
    root.style.setProperty("--deep-green", darkPrimary);
    root.style.setProperty("--lime", accent);
    root.style.setProperty("--cream", background);
    root.style.backgroundColor = background;
    document.title = branding.shop_name.trim() || DEFAULT_BRANDING.shop_name;
  }, [branding]);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    try {
      const savedStep = step === "confirming" ? "cart" : step === "success" ? "shop" : step;
      sessionStorage.setItem("shopcore-current-view", savedStep);
      if (step === "detail") {
        const productId = selectedProduct?.id ?? restoredProductId;
        if (productId) sessionStorage.setItem("shopcore-current-product", String(productId));
      } else {
        sessionStorage.removeItem("shopcore-current-product");
      }
    } catch {
      showToast("This browser couldn't save your current page for refresh.", "info");
    }
  }, [step, selectedProduct?.id, restoredProductId]);

  useEffect(() => {
    const controller = new AbortController();
    fetchCustomerProfile(controller.signal)
      .then((profile) => {
        setCustomer(profile);
        setAccountName(profile.name);
        const preferredAddress = profile.addresses.find((address) => address.is_default) ?? profile.addresses[0];
        setCheckoutAddressId(preferredAddress?.id ?? null);
        setCheckoutUsesNewAddress(profile.addresses.length === 0);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          if (["account", "addresses", "orders", "wishlist"].includes(step)) {
            setLoginReturnStep(step);
            setLoginCancelStep("shop");
            setStep("login");
          }
          return;
        }
        setAccountError(formatPhoneError(error));
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!customer) {
      setAccountLoading(false);
      setCustomerAddresses([]);
      setCustomerOrders([]);
      setWishlist([]);
      return;
    }

    const controller = new AbortController();
    setAccountLoading(true);
    setAccountError("");
    Promise.all([
      fetchCustomerAddresses(controller.signal),
      fetchCustomerOrders(controller.signal),
      fetchWishlist(controller.signal),
    ])
      .then(([addresses, orders, items]) => {
        setCustomerAddresses(addresses);
        setCustomerOrders(orders);
        setWishlist(items);
        const preferredAddress = addresses.find((address) => address.is_default) ?? addresses[0];
        setCheckoutAddressId(preferredAddress?.id ?? null);
        setCheckoutUsesNewAddress(addresses.length === 0);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setAccountError(formatPhoneError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setAccountLoading(false);
      });
    return () => controller.abort();
  }, [customer?.id]);

  useEffect(() => {
    if (step !== "orders" || !customer) return;
    const controller = new AbortController();
    setAccountLoading(true);
    fetchCustomerOrders(controller.signal)
      .then(setCustomerOrders)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setAccountError(formatPhoneError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setAccountLoading(false);
      });
    return () => controller.abort();
  }, [step, customer?.id]);

  useEffect(() => {
    const controller = new AbortController();
    const trimmedSearch = search.trim();
    setLoadingProducts(true);
    setProductError("");

    const timeout = window.setTimeout(
      async () => {
        try {
          const response = await fetchProducts(trimmedSearch, controller.signal);
          if (isProductMatchList(response)) {
            setProducts(
              response.map((result) => ({
                product: result.product,
                matchedBy: result.matched_by,
              })),
            );
          } else {
            setProducts(response.map((product) => ({ product })));
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          setProducts([]);
          setProductError(
            error instanceof Error ? error.message : "Products couldn't be loaded.",
          );
        } finally {
          if (!controller.signal.aborted) setLoadingProducts(false);
        }
      },
      trimmedSearch ? 300 : 0,
    );

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [search]);

  useEffect(() => {
    if (step !== "detail") return;
    const productId = selectedProduct?.id ?? restoredProductId;
    if (productId === null) {
      setStep("shop");
      return;
    }
    const controller = new AbortController();
    const isRestoringProduct = selectedProduct === null;
    setDetailLoading(true);
    setRelatedLoading(true);
    setDetailError("");
    setRelatedError("");

    fetchProduct(productId, controller.signal)
      .then(setSelectedProduct)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setDetailError(error instanceof Error ? error.message : "Product details couldn't be refreshed.");
          if (isRestoringProduct) {
            setStep("shop");
            showToast("The previous product page couldn't be restored.", "info");
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });

    fetchProducts("", controller.signal)
      .then((response) =>
        setRelatedProducts(
          productCards(response).filter((item) => item.product.id !== productId),
        ),
      )
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setRelatedError(error instanceof Error ? error.message : "Other products couldn't be loaded.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRelatedLoading(false);
      });

    return () => controller.abort();
  }, [step, selectedProduct?.id, restoredProductId]);

  useEffect(() => {
    if (step === "detail" && selectedProduct) {
      pageHeading.current?.focus({ preventScroll: true });
      window.scrollTo({
        top: 0,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
      return;
    }
    pageHeading.current?.focus();
  }, [step, selectedProduct?.id]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 2800);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const cartCount = cart.length;
  const estimatedSubtotal = useMemo(() => {
    return calculateCartSubtotal(cart);
  }, [cart]);
  const minimumOrder = decimalToScaled(branding.min_order_value, 2);

  function showToast(message: string, tone: Toast["tone"] = "success") {
    setToast({ id: ++toastSequence.current, message, tone });
  }

  function startLogin(returnTo: Step = "account", product?: Product) {
    setLoginReturnStep(returnTo);
    setLoginCancelStep(returnTo === "account" ? "shop" : returnTo);
    setPendingWishlistProduct(product ?? null);
    setOtpRequested(false);
    setOtpCode("");
    setAccountError("");
    setAccountNotice("");
    setStep("login");
  }

  async function sendOtp(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setAccountError("");
    setAccountNotice("");
    if (!/^\+[1-9]\d{7,14}$/.test(loginPhone)) {
      setAccountError("Enter a phone number in international format, such as +919876543210.");
      return;
    }

    setAccountBusy(true);
    try {
      const result = await requestOtp(loginPhone);
      setOtpRequested(true);
      setAccountNotice(result.detail);
    } catch (error) {
      setAccountError(
        error instanceof ApiError && error.status === 503
          ? "Sign-in codes are temporarily unavailable. Please try again later."
          : formatPhoneError(error),
      );
    } finally {
      setAccountBusy(false);
    }
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountError("");
    if (!/^\d{6}$/.test(otpCode)) {
      setAccountError("Enter the 6-digit code.");
      return;
    }
    setAccountBusy(true);
    try {
      const result = await verifyOtp(loginPhone, otpCode);
      setCustomer(result.customer);
      setAccountName(result.customer.name);
      setPhone(result.customer.phone);
      const preferredAddress = result.customer.addresses.find((address) => address.is_default) ?? result.customer.addresses[0];
      setCheckoutAddressId(preferredAddress?.id ?? null);
      setCheckoutUsesNewAddress(result.customer.addresses.length === 0);
      if (pendingWishlistProduct) {
        try {
          const item = await addWishlistProduct(pendingWishlistProduct.id);
          setWishlist((current) => [
            ...current.filter((saved) => saved.product.id !== item.product.id),
            item,
          ]);
          showToast(`${pendingWishlistProduct.name} saved to your wishlist.`);
        } catch (error) {
          const message = `You're signed in, but ${formatPhoneError(error)}`;
          setAccountError(message);
          showToast(message, "info");
        }
        setPendingWishlistProduct(null);
      }
      setStep(loginReturnStep);
      setAccountNotice("");
    } catch (error) {
      setAccountError(formatPhoneError(error));
    } finally {
      setAccountBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountError("");
    setAccountNotice("");
    setAccountBusy(true);
    try {
      const profile = await updateCustomerProfile(accountName.trim());
      setCustomer(profile);
      setAccountName(profile.name);
      setAccountNotice("Your profile has been updated.");
    } catch (error) {
      setAccountError(formatPhoneError(error));
    } finally {
      setAccountBusy(false);
    }
  }

  function beginAddressEdit(address?: CustomerAddress) {
    setEditingAddressId(address?.id ?? null);
    setAddressForm(address ? { ...address } : { ...EMPTY_ADDRESS });
    setShowAddressForm(true);
    setAccountError("");
    setAccountNotice("");
  }

  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountError("");
    setAccountNotice("");
    setAccountBusy(true);
    try {
      if (editingAddressId === null) {
        await createCustomerAddress(addressForm);
      } else {
        await updateCustomerAddress(editingAddressId, addressForm);
      }
      const addresses = await fetchCustomerAddresses();
      setCustomerAddresses(addresses);
      const preferredAddress = addresses.find((address) => address.is_default) ?? addresses[0];
      setCheckoutAddressId(preferredAddress?.id ?? null);
      setEditingAddressId(null);
      setShowAddressForm(false);
      setAddressForm({ ...EMPTY_ADDRESS });
      setAccountNotice("Address saved.");
    } catch (error) {
      setAccountError(formatPhoneError(error));
    } finally {
      setAccountBusy(false);
    }
  }

  async function removeAddress(address: CustomerAddress) {
    if (!window.confirm(`Remove the ${address.label} address?`)) return;
    setAccountError("");
    setAccountNotice("");
    setAccountBusy(true);
    try {
      await deleteCustomerAddress(address.id);
      const addresses = await fetchCustomerAddresses();
      setCustomerAddresses(addresses);
      if (checkoutAddressId === address.id) {
        const preferredAddress = addresses.find((item) => item.is_default) ?? addresses[0];
        setCheckoutAddressId(preferredAddress?.id ?? null);
        setCheckoutUsesNewAddress(addresses.length === 0);
      }
      setAccountNotice("Address removed.");
    } catch (error) {
      setAccountError(formatPhoneError(error));
    } finally {
      setAccountBusy(false);
    }
  }

  async function toggleWishlist(product: Product) {
    if (!customer) {
      startLogin(step === "detail" ? "detail" : "shop", product);
      return;
    }
    const alreadySaved = wishlist.some((item) => item.product.id === product.id);
    setAccountError("");
    try {
      if (alreadySaved) {
        await removeWishlistProduct(product.id);
        setWishlist((current) => current.filter((item) => item.product.id !== product.id));
        showToast(`${product.name} removed from your wishlist.`, "info");
      } else {
        const item = await addWishlistProduct(product.id);
        setWishlist((current) => [...current.filter((saved) => saved.product.id !== product.id), item]);
        showToast(`${product.name} saved to your wishlist.`);
      }
    } catch (error) {
      setAccountError(formatPhoneError(error));
      showToast(formatPhoneError(error), "info");
    }
  }

  async function signOut() {
    setAccountError("");
    setAccountBusy(true);
    try {
      await logoutCustomer();
      setCustomer(null);
      setCustomerAddresses([]);
      setCustomerOrders([]);
      setWishlist([]);
      setStep("shop");
      showToast("You’ve signed out.", "info");
    } catch (error) {
      setAccountError(formatPhoneError(error));
    } finally {
      setAccountBusy(false);
    }
  }

  function openProduct(product: Product) {
    setSelectedProduct(product);
    setRelatedProducts(products.filter((item) => item.product.id !== product.id));
    setStep("detail");
  }

  function browseAllProducts() {
    setSearch("");
    setStep("shop");
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }

  function addToCart(product: Product): boolean {
    const existing = cart.find((item) => item.product.id === product.id);
    const currentQty = existing ? decimalToScaled(existing.quantity, 3) ?? 0n : 0n;
    const cap = stockMilli(product);
    if (currentQty >= cap) {
      showToast(`${product.name} is already at the available quantity.`, "info");
      return false;
    }

    const nextQty = currentQty + 1000n > cap ? cap : currentQty + 1000n;
    const updated: CartItem = {
      product,
      quantity: formatScaled(nextQty, 3),
      requestedText: existing?.requestedText ?? "",
    };
    setCart(
      existing
        ? cart.map((item) => (item.product.id === product.id ? updated : item))
        : [...cart, updated],
    );
    showToast(`${product.name} added to your basket.`);
    return true;
  }

  function updateQuantity(productId: number, quantity: string) {
    setCart((current) =>
      current.map((item) => (item.product.id === productId ? { ...item, quantity } : item)),
    );
  }

  function removeFromCart(productId: number) {
    setCart((current) => current.filter((item) => item.product.id !== productId));
  }

  function adjustQuantity(item: CartItem, direction: -1 | 1) {
    const quantity = decimalToScaled(item.quantity, 3);
    if (quantity === null) return;
    if (direction === -1 && quantity <= 1000n) {
      removeFromCart(item.product.id);
      return;
    }
    const adjusted = quantity + BigInt(direction) * 1000n;
    if (adjusted > stockMilli(item.product)) {
      showToast(`Only ${formatQuantity(item.product.stock)} ${item.product.unit} available.`, "info");
      return;
    }
    updateQuantity(item.product.id, formatScaled(adjusted, 3));
  }

  async function revalidateCart(): Promise<CartItem[] | null> {
    let response: Product[] | ProductMatch[];
    try {
      response = await fetchProducts("");
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : "Basket could not be checked.");
      return null;
    }
    const currentProducts = isProductMatchList(response)
      ? response.map((result) => result.product)
      : response;

    const byId = new Map(currentProducts.map((product) => [product.id, product]));
    let hasIssues = false;
    const refreshedCart = cart.map((item) => {
      const latest = byId.get(item.product.id);
      if (!latest) {
        hasIssues = true;
        return {
          ...item,
          product: { ...item.product, in_stock: false, stock: "0.000" },
        };
      }
      const updated = { ...item, product: latest };
      if (quantityIssue(updated)) hasIssues = true;
      return updated;
    });
    setCart(refreshedCart);

    if (hasIssues) {
      setCheckoutError("Review the availability and quantities in your basket before continuing.");
      setStep("cart");
      return null;
    }
    return refreshedCart;
  }

  async function validateMinimumOrder(items: CartItem[]): Promise<boolean> {
    try {
      const currentBranding = await fetchShopBranding();
      setBranding(currentBranding);
      setBrandingError("");

      const minimum = decimalToScaled(currentBranding.min_order_value, 2);
      const subtotal = calculateCartSubtotal(items);
      if (minimum === null || subtotal === null) {
        setCheckoutError("The minimum order value couldn't be checked. Please try again.");
        return false;
      }
      if (subtotal < minimum) {
        const remaining = minimum - subtotal;
        setCheckoutError(`Add ${formatINR(remaining)} more to meet the ${formatINR(minimum)} minimum order.`);
        setStep("cart");
        return false;
      }
      return true;
    } catch (error) {
      setCheckoutError(
        error instanceof Error
          ? `The minimum order value couldn't be checked. ${error.message}`
          : "The minimum order value couldn't be checked. Please try again.",
      );
      return false;
    }
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionLock.current) return;
    if (draftOrder) {
      setStep("confirming");
      return;
    }
    submissionLock.current = true;
    setCheckoutError("");
    setSubmitting(true);

    const currentPhone = phone.trim();
    if (!customer && !PHONE_PATTERN.test(currentPhone)) {
      setCheckoutError("Enter a phone number with 7–15 digits, optionally starting with +.");
      setSubmitting(false);
      submissionLock.current = false;
      return;
    }

    let orderAddress:
      | {
          address_id?: number;
          delivery_address?: Omit<CustomerAddressInput, "is_default">;
          save_address_as_default?: boolean;
        }
      | undefined;
    if (customer) {
      if (checkoutUsesNewAddress) {
        orderAddress = {
          delivery_address: deliveryAddress(checkoutAddressForm),
          save_address_as_default: checkoutSaveAddressAsDefault,
        };
      } else if (
        checkoutAddressId === null ||
        !customerAddresses.some((address) => address.id === checkoutAddressId)
      ) {
        setCheckoutError("Choose a saved address or enter a new delivery address.");
        setSubmitting(false);
        submissionLock.current = false;
        return;
      } else {
        orderAddress = { address_id: checkoutAddressId };
      }
    }

    if (!reviewingCheckout) {
      const refreshedCart = await revalidateCart();
      if (!refreshedCart || !(await validateMinimumOrder(refreshedCart))) {
        setSubmitting(false);
        submissionLock.current = false;
        return;
      }
      setCheckoutError("");
      setReviewingCheckout(true);
      setSubmitting(false);
      submissionLock.current = false;
      return;
    }

    const refreshedCart = await revalidateCart();
    if (!refreshedCart || !(await validateMinimumOrder(refreshedCart))) {
      setSubmitting(false);
      submissionLock.current = false;
      return;
    }

    try {
      const normalizedItems = refreshedCart.map((item) => {
        const quantity = decimalToScaled(item.quantity, 3);
        if (quantity === null || quantity <= 0n) throw new Error("Check item quantities in your basket.");
        return { ...item, quantity: formatScaled(quantity, 3) };
      });
      setOrderItems(normalizedItems);
      const draft = await createOrder(
        customer ? undefined : currentPhone,
        customer ? undefined : name,
        deliveryMode,
        normalizedItems,
        orderAddress,
      );
      setDraftOrder(draft);
      setStep("confirming");
      await confirmDraft(draft);
    } catch (error) {
      setCheckoutError(
        error instanceof Error ? error.message : "Your order couldn't be started.",
      );
      setSubmitting(false);
      submissionLock.current = false;
    }
  }

  async function confirmDraft(order: OrderResponse) {
    try {
      const confirmed = await confirmOrder(order.id, order.public_token);
      if (confirmed.status !== "PLACED") {
        throw new Error("The shop did not confirm this order. Please retry confirmation.");
      }
      setPlacedOrder(confirmed);
      setCart([]);
      setConfirmationError("");
      setStep("success");
    } catch (error) {
      setConfirmationError(
        error instanceof Error ? error.message : "Order confirmation failed. Please retry.",
      );
      setStep("confirming");
    } finally {
      setSubmitting(false);
      submissionLock.current = false;
    }
  }

  function retryConfirmation() {
    if (!draftOrder || submissionLock.current) return;
    submissionLock.current = true;
    setSubmitting(true);
    setConfirmationError("");
    void confirmDraft(draftOrder);
  }

  function continueShopping() {
    if (draftOrder && !placedOrder) return;
    setStep("shop");
    setReviewingCheckout(false);
    setPlacedOrder(null);
    setDraftOrder(null);
    setOrderItems([]);
    setCheckoutError("");
    setConfirmationError("");
  }

  const hasSubstitutes = products.some((item) => item.matchedBy === "substitute");
  const displayShopName = branding.shop_name.trim() || DEFAULT_BRANDING.shop_name;
  const selectedCartItem = selectedProduct
    ? cart.find((item) => item.product.id === selectedProduct.id)
    : undefined;
  const selectedCheckoutAddress = customerAddresses.find((address) => address.id === checkoutAddressId);

  return (
    <div className="app-shell">
      <div className="topline">
        <span><Icon name="leaf" size={15} /> A simpler way to stock up</span>
        <span className="topline-note">Your everyday shop, made easy</span>
      </div>

      <header className="site-header">
        <button
          className="brand"
          type="button"
          onClick={continueShopping}
          disabled={submitting || Boolean(draftOrder && !placedOrder)}
          aria-label={`${displayShopName} home`}
        >
          <BrandMark logo={branding.logo} />
          <span>{displayShopName}</span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <button
            type="button"
            className={["shop", "detail"].includes(step) ? "nav-link active" : "nav-link"}
            onClick={() => setStep("shop")}
            disabled={submitting || Boolean(draftOrder && !placedOrder)}
          >
            Shop
          </button>
          {customer && (
            <button
              type="button"
              className={step === "orders" ? "nav-link active" : "nav-link"}
              onClick={() => setStep("orders")}
              disabled={submitting || Boolean(draftOrder && !placedOrder)}
            >
              My orders
            </button>
          )}
        </nav>
        <button
          className="header-account"
          type="button"
          aria-label={customer ? "Open your account" : "Sign in"}
          onClick={() => customer ? setStep("account") : startLogin("account")}
          disabled={submitting || Boolean(draftOrder && !placedOrder)}
        >
          <Icon name="user" size={18} />
          <span>{customer?.name.trim() || (customer ? "Account" : "Sign in")}</span>
        </button>
        <button
          className="header-cart"
          type="button"
          onClick={() => setStep("cart")}
          disabled={submitting || Boolean(draftOrder && !placedOrder)}
          aria-label={`View basket, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}
        >
          <Icon name="basket" size={19} />
          <span className="header-cart-label">Basket</span>
          <span className="cart-count">{cartCount}</span>
        </button>
      </header>

      {toast && (
        <div
          className={`toast toast-${toast.tone}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          key={toast.id}
        >
          <span className="toast-icon">
            <Icon name={toast.tone === "success" ? "check" : "basket"} size={18} />
          </span>
          <span className="toast-message">{toast.message}</span>
          <button
            type="button"
            className="toast-dismiss"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <main>
        {brandingError && (
          <p className="alert alert-error branding-alert" role="alert">{brandingError}</p>
        )}
        {step === "shop" && (
          <>
            <section className="hero">
              <div className="hero-copy">
                <p className="eyebrow"><span className="eyebrow-line" /> A GOOD DAY STARTS HERE</p>
                <h1>Everyday essentials.<br /><span>One easy basket.</span></h1>
                <p className="hero-description">
                  Find what you need, check what’s available, and place your order in a few simple steps.
                </p>
                <a className="hero-link" href="#products">
                  Browse the shop <Icon name="arrow" size={17} />
                </a>
              </div>
              <div className="hero-illustration" aria-hidden="true">
                <div className="hero-sun" />
                <div className="hero-stem stem-one" />
                <div className="hero-stem stem-two" />
                <div className="hero-leaf leaf-one" />
                <div className="hero-leaf leaf-two" />
                <div className="hero-basket">
                  <span className="basket-handle" />
                  <span className="basket-body"><i /><i /><i /></span>
                </div>
                <span className="hero-orbit orbit-one" />
                <span className="hero-orbit orbit-two" />
              </div>
            </section>

            <section className="shop-section" id="products">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">YOUR LOCAL SHOP</p>
                  <h2 ref={pageHeading} tabIndex={-1}>Find your favourites</h2>
                </div>
                <p className="section-aside">Good things for your everyday.</p>
              </div>
              <div className="search-wrap">
                <Icon name="search" size={21} />
                <label className="visually-hidden" htmlFor="product-search">Search products</label>
                <input
                  id="product-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search products or another name..."
                  autoComplete="off"
                />
                {search && (
                  <button
                    className="clear-search"
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                  >
                    <Icon name="close" size={17} />
                  </button>
                )}
              </div>
              <div className="results-meta" aria-live="polite">
                <span>{search.trim() ? `Results for “${search.trim()}”` : "Available products"}</span>
                {!loadingProducts && !productError && (
                  <span>{products.length} {products.length === 1 ? "item" : "items"}</span>
                )}
              </div>
              {hasSubstitutes && (
                <p className="substitute-note">
                  Some results are alternatives. Choose an available item to add it to your basket.
                </p>
              )}
              {loadingProducts ? (
                <div className="product-grid" aria-label="Loading products">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div className="product-skeleton" key={index}>
                      <div className="skeleton-art" />
                      <div className="skeleton-line" />
                      <div className="skeleton-line short" />
                    </div>
                  ))}
                </div>
              ) : productError ? (
                <div className="empty-state error-state" role="alert">
                  <div className="empty-icon"><Icon name="basket" size={25} /></div>
                  <h3>We couldn’t load the shop</h3>
                  <p>{productError}</p>
                  <button className="button button-outline" type="button" onClick={() => setSearch((value) => `${value} `)}>
                    Try again
                  </button>
                </div>
              ) : products.length ? (
                <div className="product-grid">
                  {products.map((item) => (
                    <ProductTile
                      key={item.product.id}
                      item={item}
                      cartItem={cart.find((cartItem) => cartItem.product.id === item.product.id)}
                      isWishlisted={wishlist.some((saved) => saved.product.id === item.product.id)}
                      onAdd={addToCart}
                      onAdjust={adjustQuantity}
                      onToggleWishlist={toggleWishlist}
                      onOpen={openProduct}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-icon"><Icon name="search" size={25} /></div>
                  <h3>{search.trim() ? "No matches just yet" : "Nothing to show right now"}</h3>
                  <p>{search.trim() ? "Try a different product name or search term." : "Check back soon for available products."}</p>
                  {search.trim() && (
                    <button className="button button-outline" type="button" onClick={() => setSearch("")}>
                      View all products
                    </button>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        {step === "login" && (
          <section className="flow-section account-flow">
            <p className="eyebrow">YOUR ACCOUNT</p>
            <h1 ref={pageHeading} tabIndex={-1}>{otpRequested ? "Enter your sign-in code" : "Sign in with your phone"}</h1>
            <p className="flow-intro">We’ll use a one-time code to securely access your saved details and orders.</p>
            {accountError && <p className="alert alert-error" role="alert">{accountError}</p>}
            {accountNotice && <p className="alert alert-success" role="status">{accountNotice}</p>}
            {!otpRequested ? (
              <form className="account-form" onSubmit={sendOtp}>
                <label htmlFor="login-phone">Phone number</label>
                <input
                  id="login-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={loginPhone}
                  onChange={(event) => setLoginPhone(event.target.value.replace(/[^\d+]/g, "").slice(0, 16))}
                  placeholder="+919876543210"
                  maxLength={16}
                  required
                />
                <p className="field-hint">Use international format, including your country code.</p>
                <button className="button button-primary" type="submit" disabled={accountBusy}>
                  {accountBusy ? "Sending code…" : "Send sign-in code"} <Icon name="arrow" size={17} />
                </button>
              </form>
            ) : (
              <form className="account-form" onSubmit={signIn}>
                <p className="field-hint">Code sent to <strong>{loginPhone}</strong>.</p>
                <label htmlFor="otp-code">6-digit code</label>
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otpCode}
                  onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                />
                <button className="button button-primary" type="submit" disabled={accountBusy}>
                  {accountBusy ? "Verifying…" : "Verify and sign in"} <Icon name="arrow" size={17} />
                </button>
                <button className="text-button" type="button" onClick={() => { setOtpRequested(false); setOtpCode(""); }}>
                  Use a different phone number
                </button>
                <button className="text-button" type="button" onClick={() => void sendOtp()} disabled={accountBusy}>
                  Resend code
                </button>
              </form>
            )}
            <button className="text-button" type="button" onClick={() => setStep(loginCancelStep)}>
              ← {loginCancelStep === "checkout" ? "Continue without signing in" : "Continue as guest"}
            </button>
          </section>
        )}

        {step === "account" && (
          <section className="flow-section account-flow">
            <p className="eyebrow">YOUR ACCOUNT</p>
            <h1 ref={pageHeading} tabIndex={-1}>Welcome{customer?.name.trim() ? `, ${customer.name.trim()}` : ""}</h1>
            {accountError && <p className="alert alert-error" role="alert">{accountError}</p>}
            {accountNotice && <p className="alert alert-success" role="status">{accountNotice}</p>}
            {accountLoading ? (
              <p className="field-hint">Loading your account…</p>
            ) : (
              <>
                <form className="account-form profile-form" onSubmit={saveProfile}>
                  <label htmlFor="profile-name">Your name</label>
                  <input
                    id="profile-name"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    value={accountName}
                    onChange={(event) => setAccountName(event.target.value)}
                  />
                  <label htmlFor="profile-phone">Phone number</label>
                  <input id="profile-phone" type="tel" value={customer?.phone ?? ""} readOnly />
                  <button className="button button-primary" type="submit" disabled={accountBusy}>
                    {accountBusy ? "Saving…" : "Save profile"}
                  </button>
                </form>
                <div className="account-links">
                  <button type="button" onClick={() => { setAccountError(""); setLoginReturnStep("account"); setStep("addresses"); }}>
                    <strong>Saved addresses</strong><span>Manage delivery locations</span>
                  </button>
                  <button type="button" onClick={() => { setAccountError(""); setStep("orders"); }}>
                    <strong>My orders</strong><span>View your order history</span>
                  </button>
                  <button type="button" onClick={() => { setAccountError(""); setStep("wishlist"); }}>
                    <strong>Wishlist</strong><span>{wishlist.length} saved {wishlist.length === 1 ? "item" : "items"}</span>
                  </button>
                </div>
                <button className="text-button signout-button" type="button" onClick={() => void signOut()} disabled={accountBusy}>
                  Sign out
                </button>
              </>
            )}
          </section>
        )}

        {step === "addresses" && (
          <section className="flow-section account-flow">
            <button className="text-button detail-back" type="button" onClick={() => setStep(loginReturnStep === "checkout" ? "checkout" : "account")}>
              ← {loginReturnStep === "checkout" ? "Back to checkout" : "Your account"}
            </button>
            <p className="eyebrow">DELIVERY DETAILS</p>
            <h1 ref={pageHeading} tabIndex={-1}>Saved addresses</h1>
            {accountError && <p className="alert alert-error" role="alert">{accountError}</p>}
            {accountNotice && <p className="alert alert-success" role="status">{accountNotice}</p>}
            {accountLoading ? <p className="field-hint">Loading addresses…</p> : (
              <>
                <div className="saved-address-list">
                  {customerAddresses.map((address) => (
                    <article className="saved-address-card" key={address.id}>
                      <div className="saved-address-heading">
                        <h2>{address.label}</h2>
                        {address.is_default && <span className="default-badge">Default</span>}
                      </div>
                      {addressLines(address).map((line) => <p key={line}>{line}</p>)}
                      {address.delivery_instructions && <p className="address-instructions-preview">{address.delivery_instructions}</p>}
                      <div className="address-actions">
                        <button className="text-button" type="button" onClick={() => beginAddressEdit(address)} disabled={accountBusy}>Edit</button>
                        <button className="text-button destructive-link" type="button" onClick={() => void removeAddress(address)} disabled={accountBusy}>Remove</button>
                      </div>
                    </article>
                  ))}
                  {!customerAddresses.length && <p className="field-hint">No saved addresses yet. Add one for a quicker checkout.</p>}
                </div>
                {!showAddressForm ? (
                  <button className="button button-primary" type="button" onClick={() => beginAddressEdit()} disabled={accountBusy}>
                    <Icon name="plus" size={17} /> Add an address
                  </button>
                ) : (
                  <form className="account-form address-editor" onSubmit={saveAddress}>
                    <h2>{editingAddressId === null ? "Add an address" : "Edit address"}</h2>
                    <AddressFields
                      value={addressForm}
                      idPrefix="saved-address"
                      onChange={(field, value) => setAddressForm((current) => ({ ...current, [field]: value }))}
                    />
                    <label className="checkbox-choice">
                      <input
                        type="checkbox"
                        checked={addressForm.is_default}
                        onChange={(event) => setAddressForm((current) => ({ ...current, is_default: event.target.checked }))}
                      />
                      Make this my default address
                    </label>
                    <div className="address-actions">
                      <button className="button button-primary" type="submit" disabled={accountBusy}>{accountBusy ? "Saving…" : "Save address"}</button>
                      <button className="text-button" type="button" onClick={() => { setShowAddressForm(false); setEditingAddressId(null); }} disabled={accountBusy}>Cancel</button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        )}

        {step === "orders" && (
          <section className="flow-section account-flow">
            <button className="text-button detail-back" type="button" onClick={() => setStep("account")}>← Your account</button>
            <p className="eyebrow">ORDER HISTORY</p>
            <h1 ref={pageHeading} tabIndex={-1}>My orders</h1>
            {accountError && <p className="alert alert-error" role="alert">{accountError}</p>}
            {accountLoading ? <p className="field-hint">Loading your orders…</p> : customerOrders.length ? (
              <div className="customer-order-list">
                {customerOrders.map((order) => {
                  const address = order.delivery_address_snapshot;
                  return (
                    <article className="customer-order-card" key={order.id}>
                      <div className="order-card-heading">
                        <div><h2>Order #{order.id}</h2><p>{new Date(order.created_at).toLocaleString()}</p></div>
                        <span className={`order-status status-${order.status.toLowerCase()}`}>{order.status.replaceAll("_", " ")}</span>
                      </div>
                      <div className="order-history-items">
                        {order.items.map((item, index) => (
                          <div key={`${item.product_id}-${index}`}>
                            <span>{item.product_name} · {formatQuantity(item.qty)}</span>
                            <strong>{formatINR(decimalToScaled(item.line_total, 2) ?? 0n)}</strong>
                          </div>
                        ))}
                      </div>
                      {address && addressLines(address).length > 0 && (
                        <div className="order-address-snapshot">
                          <strong>Delivered to{address.label ? ` · ${address.label}` : ""}</strong>
                          {addressLines(address).map((line) => <span key={line}>{line}</span>)}
                        </div>
                      )}
                      <div className="summary-row total-row"><span>Total</span><strong>{formatINR(decimalToScaled(order.total, 2) ?? 0n)}</strong></div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state"><div className="empty-icon"><Icon name="basket" size={25} /></div><h3>No orders yet</h3><p>Your placed orders will appear here.</p><button className="button button-primary" type="button" onClick={browseAllProducts}>Browse the shop</button></div>
            )}
          </section>
        )}

        {step === "wishlist" && (
          <section className="flow-section account-flow">
            <button className="text-button detail-back" type="button" onClick={() => setStep("account")}>← Your account</button>
            <p className="eyebrow">SAVED FOR LATER</p>
            <h1 ref={pageHeading} tabIndex={-1}>Your wishlist</h1>
            {accountError && <p className="alert alert-error" role="alert">{accountError}</p>}
            {accountLoading ? <p className="field-hint">Loading your wishlist…</p> : wishlist.length ? (
              <div className="product-grid">
                {wishlist.map((saved) => (
                  <ProductTile
                    key={saved.product.id}
                    item={{ product: saved.product }}
                    cartItem={cart.find((cartItem) => cartItem.product.id === saved.product.id)}
                    isWishlisted
                    onAdd={addToCart}
                    onAdjust={adjustQuantity}
                    onToggleWishlist={toggleWishlist}
                    onOpen={openProduct}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state"><div className="empty-icon"><Icon name="heart" size={25} /></div><h3>Your wishlist is empty</h3><p>Save products you’d like to come back to.</p><button className="button button-primary" type="button" onClick={browseAllProducts}>Explore products</button></div>
            )}
          </section>
        )}

        {step === "detail" && selectedProduct && (
          <section className="detail-section">
            <button className="text-button detail-back" type="button" onClick={() => setStep("shop")}>
              ← Back to shop
            </button>
            {detailError && (
              <p className="alert alert-error detail-alert" role="status">
                {detailError} Showing the available product information.
              </p>
            )}
            <div className="detail-layout">
              <ProductGallery product={selectedProduct} variant="detail" />
              <div className="detail-info">
                <p className="eyebrow">PRODUCT DETAILS</p>
                <div className="detail-title-row">
                  <h1 ref={pageHeading} tabIndex={-1}>{selectedProduct.name}</h1>
                  <button
                    className={`wishlist-toggle detail-wishlist ${wishlist.some((saved) => saved.product.id === selectedProduct.id) ? "is-wishlisted" : ""}`}
                    type="button"
                    aria-label={wishlist.some((saved) => saved.product.id === selectedProduct.id) ? "Remove from wishlist" : "Add to wishlist"}
                    aria-pressed={wishlist.some((saved) => saved.product.id === selectedProduct.id)}
                    onClick={() => void toggleWishlist(selectedProduct)}
                  >
                    <Icon name="heart" size={18} />
                  </button>
                </div>
                <span className={`stock-pill ${selectedProduct.in_stock ? "available" : "unavailable"}`}>
                  <span className="stock-dot" />
                  {selectedProduct.in_stock ? "In stock" : "Sold out"}
                </span>
                <p className="detail-price">
                  {formatINR(decimalToScaled(selectedProduct.price, 2) ?? 0n)}
                  <span> / {selectedProduct.unit}</span>
                </p>
                <div className="detail-purchase">
                  <div className="detail-purchase-copy">
                    {selectedProduct.in_stock ? (
                      <p className="detail-availability">
                        Available: {formatQuantity(selectedProduct.stock)} {selectedProduct.unit}
                      </p>
                    ) : (
                      <p className="detail-availability">Currently unavailable</p>
                    )}
                    {detailLoading && <p className="detail-refreshing">Updating…</p>}
                  </div>
                  {selectedCartItem ? (
                    <QuantityStepper
                      product={selectedProduct}
                      quantity={selectedCartItem.quantity}
                      onDecrease={() => adjustQuantity(selectedCartItem, -1)}
                      onIncrease={() => adjustQuantity(selectedCartItem, 1)}
                    />
                  ) : (
                    <button
                      className="button button-primary detail-add"
                      type="button"
                      disabled={!selectedProduct.in_stock}
                      onClick={() => addToCart(selectedProduct)}
                    >
                      <Icon name="plus" size={18} />
                      Add to basket
                    </button>
                  )}
                </div>
              </div>
            </div>

            {selectedProduct.show_details &&
              Boolean(selectedProduct.description?.trim() || selectedProduct.nutrition_facts?.length) && (
                <section className="product-info-section" aria-labelledby="product-info-heading">
                  <p className="eyebrow">ABOUT THIS PRODUCT</p>
                  <h2 id="product-info-heading">Product information</h2>
                  {selectedProduct.description?.trim() && (
                    <p className="product-description">{selectedProduct.description}</p>
                  )}
                  {selectedProduct.nutrition_facts?.length ? (
                    <div className="nutrition-panel">
                      <h3>Nutrition information</h3>
                      <dl className="nutrition-list">
                        {selectedProduct.nutrition_facts
                          .slice()
                          .sort((a, b) => a.sort_order - b.sort_order)
                          .map((fact) => (
                            <div className="nutrition-row" key={fact.id}>
                              <dt>{fact.label}</dt>
                              <dd>{fact.value}</dd>
                            </div>
                          ))}
                      </dl>
                    </div>
                  ) : null}
                </section>
              )}

            <section className="related-section" aria-labelledby="related-heading">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">KEEP EXPLORING</p>
                  <h2 id="related-heading">More products</h2>
                </div>
                <p className="section-aside">Other items in the shop</p>
              </div>
              {relatedError && (
                <p className="alert alert-error" role="status">
                  Other products couldn't be loaded. {relatedError}
                </p>
              )}
              {relatedLoading && !relatedProducts.length ? (
                <div className="product-grid" aria-label="Loading other products">
                  {Array.from({ length: 3 }, (_, index) => (
                    <div className="product-skeleton" key={index}>
                      <div className="skeleton-art" />
                      <div className="skeleton-line" />
                      <div className="skeleton-line short" />
                    </div>
                  ))}
                </div>
              ) : relatedProducts.length ? (
                <div className="product-grid">
                  {relatedProducts.slice(0, RELATED_PRODUCT_LIMIT).map((item) => (
                    <ProductTile
                      key={item.product.id}
                      item={item}
                      cartItem={cart.find((cartItem) => cartItem.product.id === item.product.id)}
                      isWishlisted={wishlist.some((saved) => saved.product.id === item.product.id)}
                      onAdd={addToCart}
                      onAdjust={adjustQuantity}
                      onToggleWishlist={toggleWishlist}
                      onOpen={openProduct}
                    />
                  ))}
                </div>
              ) : (
                <p className="related-empty">There are no other products to show right now.</p>
              )}
              {relatedProducts.length > RELATED_PRODUCT_LIMIT && (
                <div className="related-actions">
                  <button className="button button-outline" type="button" onClick={browseAllProducts}>
                    View all products <Icon name="arrow" size={16} />
                  </button>
                </div>
              )}
            </section>
          </section>
        )}

        {step === "cart" && (
          <section className="flow-section">
            <p className="eyebrow">YOUR ORDER</p>
            <h1 ref={pageHeading} tabIndex={-1}>Your basket</h1>
            {checkoutError && <p className="alert alert-error" role="alert">{checkoutError}</p>}
            {!cart.length ? (
              <div className="empty-state cart-empty">
                <div className="empty-icon"><Icon name="basket" size={25} /></div>
                <h3>Your basket is waiting</h3>
                <p>Browse the shop and add the things you need.</p>
                <button className="button button-primary" type="button" onClick={continueShopping}>
                  Browse products <Icon name="arrow" size={17} />
                </button>
              </div>
            ) : (
              <div className="cart-layout">
                <div className="cart-list">
                  {cart.map((item) => {
                    const issue = quantityIssue(item);
                    return (
                      <article className="cart-row" key={item.product.id}>
                        <div className="cart-product-mark" aria-hidden="true">
                          {item.product.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="cart-product-info">
                          <h2>{item.product.name}</h2>
                          <p>{formatINR(decimalToScaled(item.product.price, 2) ?? 0n)} / {item.product.unit}</p>
                          {issue && (
                            <p className="field-error" id={`quantity-error-${item.product.id}`}>
                              {issue}
                            </p>
                          )}
                        </div>
                        <div className="quantity-control" aria-label={`Quantity of ${item.product.name}`}>
                          <button
                            type="button"
                            onClick={() => adjustQuantity(item, -1)}
                            aria-label={`Decrease ${item.product.name} quantity`}
                          >
                            <Icon name="minus" size={16} />
                          </button>
                          <label className="visually-hidden" htmlFor={`quantity-${item.product.id}`}>
                            Quantity in {item.product.unit}
                          </label>
                          <input
                            id={`quantity-${item.product.id}`}
                            type="text"
                            inputMode="decimal"
                            value={item.quantity}
                            onChange={(event) => updateQuantity(item.product.id, event.target.value)}
                            onBlur={() => {
                              const value = decimalToScaled(item.quantity, 3);
                              if (value !== null && value > 0n) {
                                updateQuantity(item.product.id, formatScaled(value, 3));
                              }
                            }}
                            aria-invalid={Boolean(issue)}
                            aria-describedby={issue ? `quantity-error-${item.product.id}` : undefined}
                          />
                          <button
                            type="button"
                            onClick={() => adjustQuantity(item, 1)}
                            aria-label={`Increase ${item.product.name} quantity`}
                          >
                            <Icon name="plus" size={16} />
                          </button>
                        </div>
                        <div className="cart-line-price">
                          <strong>
                            {lineTotalCents(item.product.price, item.quantity) === null
                              ? "—"
                              : formatINR(lineTotalCents(item.product.price, item.quantity)!)}
                          </strong>
                          <button
                            className="remove-button"
                            type="button"
                            onClick={() => removeFromCart(item.product.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </article>
                    );
                  })}
                  <button className="text-button continue-link" type="button" onClick={continueShopping}>
                    <span aria-hidden="true">←</span> Continue shopping
                  </button>
                </div>
                <aside className="order-summary">
                  <h2>Order summary</h2>
                  <div className="summary-row">
                    <span>Subtotal estimate</span>
                    <strong>{estimatedSubtotal === null ? "Review quantities" : formatINR(estimatedSubtotal)}</strong>
                  </div>
                  {cart.length > 0 && (
                    <MinimumOrderProgress subtotal={estimatedSubtotal} minimum={minimumOrder} />
                  )}
                  <p className="summary-caption">Delivery fee is calculated by the shop when you place your order.</p>
                  <button
                    className="button button-primary button-wide"
                    type="button"
                    disabled={cart.some((item) => quantityIssue(item) !== null)}
                    onClick={async () => {
                      setCheckoutError("");
                      if (!(await validateMinimumOrder(cart))) return;
                      setReviewingCheckout(false);
                      setStep("checkout");
                    }}
                  >
                    Continue to checkout <Icon name="arrow" size={17} />
                  </button>
                  <p className="secure-note"><Icon name="check" size={15} /> No payment required online</p>
                </aside>
              </div>
            )}
          </section>
        )}

        {step === "checkout" && (
          <section className="flow-section checkout-section">
            <ProgressSteps active={1} />
            <p className="eyebrow">ALMOST THERE</p>
            <h1 ref={pageHeading} tabIndex={-1}>{reviewingCheckout ? "Review your order" : "Your details"}</h1>
            <p className="flow-intro">
              {reviewingCheckout
                ? "Check your contact and delivery details before placing your order."
                : "Just the essentials so the shop can prepare your order."}
            </p>
            {checkoutError && <p className="alert alert-error" role="alert">{checkoutError}</p>}
            <div className="checkout-layout">
              <form className="checkout-form" onSubmit={placeOrder}>
                {reviewingCheckout ? (
                  <div className="checkout-review">
                    <section className="review-section">
                      <div className="review-section-heading"><h2>Contact</h2><button className="text-button" type="button" onClick={() => setReviewingCheckout(false)}>Edit</button></div>
                      <p>{customer?.name.trim() || name.trim() || "Customer"}</p>
                      <p>{customer?.phone ?? phone}</p>
                    </section>
                    {customer && (
                      <section className="review-section">
                        <div className="review-section-heading"><h2>Delivery address</h2><button className="text-button" type="button" onClick={() => setReviewingCheckout(false)}>Edit</button></div>
                        <strong>{checkoutUsesNewAddress ? checkoutAddressForm.label : selectedCheckoutAddress?.label}</strong>
                        {(checkoutUsesNewAddress
                          ? addressLines(checkoutAddressForm)
                          : selectedCheckoutAddress ? addressLines(selectedCheckoutAddress) : []
                        ).map((line) => <p key={line}>{line}</p>)}
                        {checkoutUsesNewAddress && checkoutSaveAddressAsDefault && <p className="field-hint">This address will be saved as your default.</p>}
                      </section>
                    )}
                    <section className="review-section">
                      <div className="review-section-heading"><h2>Delivery</h2><button className="text-button" type="button" onClick={() => setReviewingCheckout(false)}>Edit</button></div>
                      <p>{deliveryMode === "EXPRESS" ? "Express" : "Standard"} delivery</p>
                    </section>
                    <div className="checkout-actions">
                      <button className="text-button" type="button" onClick={() => setStep("cart")} disabled={submitting}>← Back to basket</button>
                      <button className="button button-primary" type="submit" disabled={submitting || !cart.length}>
                        {submitting ? "Placing order…" : "Place order"} {!submitting && <Icon name="arrow" size={17} />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {customer ? (
                      <fieldset className="form-section">
                        <legend>Contact details</legend>
                        <p className="signed-in-note">Signed in as <strong>{customer.name.trim() || customer.phone}</strong> · {customer.phone}</p>
                      </fieldset>
                    ) : (
                      <fieldset className="form-section">
                        <legend>Contact details</legend>
                        <label htmlFor="customer-name">Name <span className="optional">(optional)</span></label>
                        <input
                          id="customer-name"
                          type="text"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          maxLength={120}
                          autoComplete="name"
                          placeholder="How should we address you?"
                        />
                        <label htmlFor="customer-phone">Phone number</label>
                        <input
                          id="customer-phone"
                          type="tel"
                          value={phone}
                          onChange={(event) => setPhone(formatPhoneInput(event.target.value))}
                          required
                          pattern="[+]?[0-9]{7,15}"
                          maxLength={16}
                          autoComplete="tel"
                          placeholder="+91 98765 43210"
                          aria-describedby="phone-help"
                        />
                        <p className="field-hint" id="phone-help">7–15 digits, with an optional + prefix.</p>
                        <button className="text-button checkout-login-link" type="button" onClick={() => startLogin("checkout")}>
                          Sign in to use saved addresses
                        </button>
                      </fieldset>
                    )}
                    {customer && (
                      <fieldset className="form-section address-selection">
                        <legend>Delivery address</legend>
                        {customerAddresses.map((address) => (
                          <label className={`delivery-choice saved-address-choice ${!checkoutUsesNewAddress && checkoutAddressId === address.id ? "selected" : ""}`} key={address.id}>
                            <input
                              type="radio"
                              name="checkout-address"
                              checked={!checkoutUsesNewAddress && checkoutAddressId === address.id}
                              onChange={() => { setCheckoutAddressId(address.id); setCheckoutUsesNewAddress(false); }}
                            />
                            <span className="radio-custom" />
                            <span className="delivery-copy">
                              <strong>{address.label}{address.is_default ? " · Default" : ""}</strong>
                              {addressLines(address).map((line) => <small key={line}>{line}</small>)}
                            </span>
                          </label>
                        ))}
                        <label className={`delivery-choice ${checkoutUsesNewAddress ? "selected" : ""}`}>
                          <input
                            type="radio"
                            name="checkout-address"
                            checked={checkoutUsesNewAddress}
                            onChange={() => setCheckoutUsesNewAddress(true)}
                          />
                          <span className="radio-custom" />
                          <span className="delivery-copy"><strong>Use a different address</strong><small>Enter an address for this order</small></span>
                        </label>
                        {checkoutUsesNewAddress && (
                          <>
                            <AddressFields
                              value={checkoutAddressForm}
                              idPrefix="checkout-address"
                              onChange={(field, value) => setCheckoutAddressForm((current) => ({ ...current, [field]: value }))}
                            />
                            <label className="checkbox-choice">
                              <input
                                type="checkbox"
                                checked={checkoutSaveAddressAsDefault}
                                onChange={(event) => setCheckoutSaveAddressAsDefault(event.target.checked)}
                              />
                              Save this address as my default
                            </label>
                          </>
                        )}
                        <button className="text-button checkout-login-link" type="button" onClick={() => { setLoginReturnStep("checkout"); setStep("addresses"); }}>
                          Manage saved addresses
                        </button>
                      </fieldset>
                    )}
                    <fieldset className="form-section delivery-options">
                      <legend>Choose delivery</legend>
                      <label className={`delivery-choice ${deliveryMode === "STANDARD" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="delivery"
                          value="STANDARD"
                          checked={deliveryMode === "STANDARD"}
                          onChange={() => setDeliveryMode("STANDARD")}
                        />
                        <span className="radio-custom" />
                        <span className="delivery-copy"><strong>Standard</strong><small>Delivery fee shown when your order is placed</small></span>
                      </label>
                      <label className={`delivery-choice ${deliveryMode === "EXPRESS" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="delivery"
                          value="EXPRESS"
                          checked={deliveryMode === "EXPRESS"}
                          onChange={() => setDeliveryMode("EXPRESS")}
                        />
                        <span className="radio-custom" />
                        <span className="delivery-copy"><strong>Express</strong><small>Delivery fee shown when your order is placed</small></span>
                      </label>
                    </fieldset>
                    <div className="checkout-actions">
                      <button className="text-button" type="button" onClick={() => setStep("cart")} disabled={submitting}>← Back to basket</button>
                      <button className="button button-primary" type="submit" disabled={submitting || !cart.length}>
                        Review order <Icon name="arrow" size={17} />
                      </button>
                    </div>
                  </>
                )}
              </form>
              <aside className="order-summary checkout-summary">
                <h2>In your basket <span>{cart.length}</span></h2>
                <div className="mini-cart-list">
                  {cart.map((item) => (
                    <div className="mini-cart-item" key={item.product.id}>
                      <div>
                        <strong>{item.product.name}</strong>
                        <span>{formatQuantity(item.quantity)} {item.product.unit}</span>
                      </div>
                      <strong>
                        {lineTotalCents(item.product.price, item.quantity) === null
                          ? "—"
                          : formatINR(lineTotalCents(item.product.price, item.quantity)!)}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className="summary-row">
                  <span>Subtotal estimate</span>
                  <strong>{estimatedSubtotal === null ? "—" : formatINR(estimatedSubtotal)}</strong>
                </div>
                <MinimumOrderProgress subtotal={estimatedSubtotal} minimum={minimumOrder} />
                <p className="summary-caption">Final subtotal and delivery fee are confirmed by the shop.</p>
              </aside>
            </div>
          </section>
        )}

        {step === "confirming" && (
          <section className="flow-section status-section">
            <ProgressSteps active={2} />
            <div className={`status-mark ${confirmationError ? "status-warning" : ""}`}>
              {confirmationError ? <Icon name="basket" size={28} /> : <span className="spinner" />}
            </div>
            <p className="eyebrow">{confirmationError ? "ACTION NEEDED" : "SECURE YOUR ORDER"}</p>
            <h1 ref={pageHeading} tabIndex={-1}>
              {confirmationError ? "Your order needs confirmation" : "Confirming your order"}
            </h1>
            {confirmationError ? (
              <>
                <p className="status-description">{confirmationError} Your basket is saved, and you can retry confirmation without creating another order.</p>
                {draftOrder && (
                  <div className="draft-review">
                    <h2>Order awaiting confirmation</h2>
                    <div className="review-items">
                      {orderItems.map((item) => (
                        <div className="review-item" key={item.product.id}>
                          <span>{item.product.name} <small>{formatQuantity(item.quantity)} {item.product.unit}</small></span>
                        </div>
                      ))}
                    </div>
                    <div className="summary-row">
                      <span>Draft total</span>
                      <strong>{formatINR(decimalToScaled(draftOrder.total, 2) ?? 0n)}</strong>
                    </div>
                  </div>
                )}
                <button className="button button-primary" type="button" onClick={retryConfirmation} disabled={submitting}>
                  {submitting ? "Retrying…" : "Retry confirmation"} <Icon name="arrow" size={17} />
                </button>
              </>
            ) : (
              <p className="status-description">The shop is checking availability and confirming your order. This can take a moment.</p>
            )}
          </section>
        )}

        {step === "success" && placedOrder && (
          <section className="flow-section status-section success-section">
            <div className="success-check"><Icon name="check" size={34} /></div>
            <p className="eyebrow">ORDER PLACED</p>
            <h1 ref={pageHeading} tabIndex={-1}>You’re all set.</h1>
            <p className="status-description">Your order is confirmed. Thank you for shopping with {displayShopName}.</p>
            <div className="success-items" aria-label="Items in your order">
              {orderItems.map((item) => (
                <div className="success-item" key={item.product.id}>
                  <span>{item.product.name}</span>
                  <span>{formatQuantity(item.quantity)} {item.product.unit}</span>
                </div>
              ))}
            </div>
            {placedOrder.delivery_address_snapshot &&
              addressLines(placedOrder.delivery_address_snapshot).length > 0 && (
                <div className="success-address">
                  <strong>Delivery address{placedOrder.delivery_address_snapshot.label ? ` · ${placedOrder.delivery_address_snapshot.label}` : ""}</strong>
                  {addressLines(placedOrder.delivery_address_snapshot).map((line) => <span key={line}>{line}</span>)}
                </div>
              )}
            <div className="success-summary">
              <div className="summary-row"><span>Subtotal</span><strong>{formatINR(decimalToScaled(placedOrder.subtotal, 2) ?? 0n)}</strong></div>
              <div className="summary-row">
                <span>{placedOrder.delivery_mode === "EXPRESS" ? "Express" : "Standard"} delivery</span>
                <strong>{formatINR(decimalToScaled(placedOrder.delivery_fee, 2) ?? 0n)}</strong>
              </div>
              <div className="summary-row total-row">
                <span>Total</span><strong>{formatINR(decimalToScaled(placedOrder.total, 2) ?? 0n)}</strong>
              </div>
            </div>
            <button className="button button-primary" type="button" onClick={continueShopping}>
              Back to the shop <Icon name="arrow" size={17} />
            </button>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-brand"><BrandMark logo={branding.logo} iconSize={18} /> {displayShopName}</div>
        <p>Thoughtful shopping, made simple.</p>
        <span className="footer-copyright">© {new Date().getFullYear()} {displayShopName}</span>
      </footer>
    </div>
  );
}

export default App;
