import type {
  CartItem,
  CustomerAddress,
  CustomerAddressInput,
  CustomerOrder,
  CustomerProfile,
  DeliveryMode,
  OrderResponse,
  Product,
  ShopBranding,
  WishlistItem,
} from "./types";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let csrfTokenRequest: Promise<string> | null = null;

async function getCsrfToken(): Promise<string> {
  if (!csrfTokenRequest) {
    csrfTokenRequest = (async () => {
      const response = await fetch(`${API_BASE_URL}/auth/csrf/`, {
        headers: { Accept: "application/json" },
        credentials: "include",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new ApiError(errorMessage(payload, response.status), response.status);
      }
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
  let response: Response;
  const method = (init?.method ?? "GET").toUpperCase();
  const csrf = !["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)
    ? await getCsrfToken()
    : null;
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
    throw new ApiError(
      "We couldn't reach the shop. Check your connection and try again.",
      0,
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      response.status === 403 &&
      typeof (payload as Record<string, unknown> | null)?.detail === "string" &&
      String((payload as Record<string, unknown>).detail).toLowerCase().includes("csrf")
    ) {
      csrfTokenRequest = null;
    }
    throw new ApiError(errorMessage(payload, response.status), response.status);
  }
  return payload as T;
}

function errorMessage(payload: unknown, status: number): string {
  const data =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : null;
  const error = data?.error;
  const businessMessage =
    error && typeof error === "object"
      ? (error as Record<string, unknown>).message
      : undefined;
  if (typeof businessMessage === "string") return businessMessage;
  if (typeof data?.detail === "string") return data.detail;

  if (status === 429) return "Too many requests. Please wait a moment and retry.";
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "This request isn't authorized. Please sign in again and retry.";
  if (status === 409)
    return "Some items are no longer available. Review your basket and try again.";
  if (status >= 500) return "The shop is having trouble right now. Please try again.";

  if (data && typeof data === "object") {
    const messages: string[] = [];
    const collectMessages = (value: unknown) => {
      if (typeof value === "string") {
        messages.push(value);
      } else if (Array.isArray(value)) {
        value.forEach(collectMessages);
      } else if (value && typeof value === "object") {
        Object.values(value).forEach(collectMessages);
      }
    };
    collectMessages(data);
    if (messages.length) return messages.join(" ");
  }

  return "Something went wrong. Please check your details and try again.";
}

export function fetchProducts(query: string, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  const suffix = params.size ? `?${params.toString()}` : "";
  return request<Product[] | ProductMatch[]>(`/products/${suffix}`, { signal });
}

export async function fetchShopBranding(signal?: AbortSignal) {
  const branding = await request<ShopBranding>("/shop/", { signal });
  if (!branding || typeof branding.min_order_value !== "string") {
    throw new ApiError(
      "The shop API is missing min_order_value. Restart or deploy the updated Django backend.",
      0,
    );
  }
  return branding;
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

export function fetchCustomerProfile(signal?: AbortSignal) {
  return request<CustomerProfile>("/me/", { signal });
}

export function updateCustomerProfile(name: string) {
  return request<CustomerProfile>("/me/", {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function logoutCustomer() {
  return request<void>("/auth/logout/", { method: "POST" });
}

export function fetchCustomerAddresses(signal?: AbortSignal) {
  return request<CustomerAddress[]>("/me/addresses/", { signal });
}

export function createCustomerAddress(data: CustomerAddressInput) {
  return request<CustomerAddress>("/me/addresses/", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateCustomerAddress(id: number, data: CustomerAddressInput) {
  return request<CustomerAddress>(`/me/addresses/${id}/`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export function deleteCustomerAddress(id: number) {
  return request<void>(`/me/addresses/${id}/`, { method: "DELETE" });
}

export function fetchCustomerOrders(signal?: AbortSignal) {
  return request<CustomerOrder[]>("/me/orders/", { signal });
}

export function fetchWishlist(signal?: AbortSignal) {
  return request<WishlistItem[]>("/me/wishlist/", { signal });
}

export function addWishlistProduct(productId: number) {
  return request<WishlistItem>("/me/wishlist/", {
    method: "POST",
    body: JSON.stringify({ product_id: productId }),
  });
}

export function removeWishlistProduct(productId: number) {
  return request<void>(`/me/wishlist/${productId}/`, { method: "DELETE" });
}

export function fetchProduct(productId: number, signal?: AbortSignal) {
  return request<Product>(`/products/${productId}/`, { signal });
}

export type ProductMatch = {
  product: Product;
  score: number;
  matched_by: "name" | "alias" | "substitute";
};

export function isProductMatchList(
  payload: Product[] | ProductMatch[],
): payload is ProductMatch[] {
  return payload.length > 0 && "product" in payload[0];
}

export async function createOrder(
  phone: string | undefined,
  name: string | undefined,
  deliveryMode: DeliveryMode,
  items: CartItem[],
  address?: {
    address_id?: number;
    delivery_address?: Omit<CustomerAddressInput, "is_default">;
    save_address_as_default?: boolean;
  },
): Promise<OrderResponse> {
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
        ...(item.requestedText.trim()
          ? { requested_text: item.requestedText.trim() }
          : {}),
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
