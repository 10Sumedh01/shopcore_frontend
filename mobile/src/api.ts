import type {
  CartItem,
  CustomerAddress,
  CustomerAddressInput,
  CustomerOrder,
  CustomerProfile,
  DeliveryMode,
  OrderResponse,
  Product,
  ProductMatch,
  ShopBranding,
  WishlistItem,
} from "./types";

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let csrfTokenRequest: Promise<string> | null = null;

function assertApiConfigured() {
  if (!API_BASE_URL) {
    throw new ApiError(
      "Set EXPO_PUBLIC_API_BASE_URL to the Django API URL. Use your computer's LAN IP for a physical device.",
      0,
    );
  }
}

function errorMessage(payload: unknown, status: number): string {
  const data = payload && typeof payload === "object"
    ? payload as Record<string, unknown>
    : null;
  const error = data?.error;
  const businessMessage = error && typeof error === "object"
    ? (error as Record<string, unknown>).message
    : undefined;
  if (typeof businessMessage === "string") return businessMessage;
  if (typeof data?.detail === "string") return data.detail;
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "This request isn't authorized. Please sign in again and retry.";
  if (status === 409) return "Some items are no longer available. Review your basket and try again.";
  if (status === 429) return "Too many requests. Please wait a moment and retry.";
  if (status >= 500) return "The shop is having trouble right now. Please try again.";
  if (data) {
    const messages: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === "string") messages.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === "object") Object.values(value).forEach(collect);
    };
    collect(data);
    if (messages.length) return messages.join(" ");
  }
  return "Something went wrong. Please check your details and try again.";
}

async function getCsrfToken(): Promise<string> {
  assertApiConfigured();
  if (!csrfTokenRequest) {
    csrfTokenRequest = (async () => {
      let response: Response;
      try {
        response = await fetch(`${API_BASE_URL}/auth/csrf/`, {
          headers: { Accept: "application/json" },
          credentials: "include",
        });
      } catch {
        throw new ApiError("Couldn't reach the shop API. Check the API URL and network.", 0);
      }
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new ApiError(errorMessage(payload, response.status), response.status);
      if (
        !payload ||
        typeof payload !== "object" ||
        typeof (payload as Record<string, unknown>).csrfToken !== "string"
      ) {
        throw new ApiError("The shop didn't return a CSRF token.", response.status);
      }
      return (payload as { csrfToken: string }).csrfToken;
    })();
  }
  try {
    return await csrfTokenRequest;
  } catch (error) {
    csrfTokenRequest = null;
    throw error;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  assertApiConfigured();
  const method = (init?.method ?? "GET").toUpperCase();
  const csrf = ["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)
    ? null
    : await getCsrfToken();

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(csrf ? { "X-CSRFToken": csrf } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError("Couldn't reach the shop API. Check the API URL and network.", 0);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (payload as Record<string, unknown> | null)?.detail;
    if (response.status === 403 && typeof detail === "string" && detail.toLowerCase().includes("csrf")) {
      csrfTokenRequest = null;
    }
    throw new ApiError(errorMessage(payload, response.status), response.status);
  }
  return payload as T;
}

export async function fetchBranding(signal?: AbortSignal) {
  const branding = await request<ShopBranding>("/shop/", { signal });
  if (!branding || typeof branding.min_order_value !== "string") {
    throw new ApiError(
      "The shop API is missing min_order_value. Restart or deploy the updated Django backend.",
      0,
    );
  }
  return branding;
}

export function fetchProducts(query = "", signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  const suffix = params.size ? `?${params.toString()}` : "";
  return request<Product[] | ProductMatch[]>(`/products/${suffix}`, { signal });
}

export function isProductMatchList(
  payload: Product[] | ProductMatch[],
): payload is ProductMatch[] {
  return payload.length > 0 && "product" in payload[0];
}

export function fetchProduct(productId: number, signal?: AbortSignal) {
  return request<Product>(`/products/${productId}/`, { signal });
}

export function requestOtp(phone: string) {
  return request<{ detail: string; expires_at: string }>("/auth/otp/request/", {
    method: "POST",
    body: JSON.stringify({ phone }),
  });
}

export function verifyOtp(phone: string, code: string) {
  return request<{ customer: CustomerProfile; expires_at: string }>("/auth/otp/verify/", {
    method: "POST",
    body: JSON.stringify({ phone, code }),
  });
}

export function fetchProfile(signal?: AbortSignal) {
  return request<CustomerProfile>("/me/", { signal });
}

export function updateProfile(name: string) {
  return request<CustomerProfile>("/me/", {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function logout() {
  return request<void>("/auth/logout/", { method: "POST" });
}

export function fetchAddresses(signal?: AbortSignal) {
  return request<CustomerAddress[]>("/me/addresses/", { signal });
}

export function createAddress(address: CustomerAddressInput) {
  return request<CustomerAddress>("/me/addresses/", {
    method: "POST",
    body: JSON.stringify(address),
  });
}

export function updateAddress(id: number, address: CustomerAddressInput) {
  return request<CustomerAddress>(`/me/addresses/${id}/`, {
    method: "PUT",
    body: JSON.stringify(address),
  });
}

export function deleteAddress(id: number) {
  return request<void>(`/me/addresses/${id}/`, { method: "DELETE" });
}

export function fetchOrders(signal?: AbortSignal) {
  return request<CustomerOrder[]>("/me/orders/", { signal });
}

export function fetchWishlist(signal?: AbortSignal) {
  return request<WishlistItem[]>("/me/wishlist/", { signal });
}

export function addWishlistItem(productId: number) {
  return request<WishlistItem>("/me/wishlist/", {
    method: "POST",
    body: JSON.stringify({ product_id: productId }),
  });
}

export function removeWishlistItem(productId: number) {
  return request<void>(`/me/wishlist/${productId}/`, { method: "DELETE" });
}

export function createOrder(
  phone: string | undefined,
  name: string | undefined,
  deliveryMode: DeliveryMode,
  items: CartItem[],
  address?: {
    address_id?: number;
    delivery_address?: Omit<CustomerAddressInput, "is_default">;
    save_address_as_default?: boolean;
  },
) {
  return request<OrderResponse>("/orders/", {
    method: "POST",
    body: JSON.stringify({
      ...(phone ? { phone } : {}),
      ...(name?.trim() ? { name: name.trim() } : {}),
      delivery_mode: deliveryMode,
      ...address,
      items: items.map((item) => ({
        product_id: item.product.id,
        qty: item.quantity,
      })),
    }),
  });
}

export function confirmOrder(orderId: number, publicToken: string) {
  return request<OrderResponse>(`/orders/${orderId}/confirm/`, {
    method: "POST",
    body: JSON.stringify({ public_token: publicToken }),
  });
}
