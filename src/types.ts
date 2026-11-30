export type ProductImage = {
  id: number;
  image: string;
  alt_text: string;
  sort_order: number;
};

export type NutritionFact = {
  id: number;
  label: string;
  value: string;
  sort_order: number;
};

export type ShopBranding = {
  shop_name: string;
  primary_color: string;
  dark_primary_color: string;
  accent_color: string;
  background_color: string;
  logo: string;
  min_order_value: string;
};

export type CustomerAddress = {
  id: number;
  label: string;
  apartment_name: string;
  tower: string;
  flat: string;
  address_line1: string;
  locality: string;
  city: string;
  state: string;
  postal_code: string;
  landmark: string;
  delivery_instructions: string;
  is_default: boolean;
};

export type CustomerAddressInput = Omit<CustomerAddress, "id">;

export type CustomerProfile = {
  id: number;
  phone: string;
  name: string;
  addresses: CustomerAddress[];
};

export type OrderAddressSnapshot = {
  label: string;
  apartment_name: string;
  tower: string;
  flat: string;
  address_line1: string;
  locality: string;
  city: string;
  state: string;
  postal_code: string;
  landmark: string;
  delivery_instructions: string;
};

export type Product = {
  id: number;
  category: number;
  name: string;
  aliases: string[];
  unit: string;
  price: string;
  stock: string;
  in_stock: boolean;
  images?: ProductImage[];
  show_details?: boolean;
  description?: string;
  nutrition_facts?: NutritionFact[];
};

export type CartItem = {
  product: Product;
  quantity: string;
  requestedText: string;
};

export type DeliveryMode = "STANDARD" | "EXPRESS";

export type OrderResponse = {
  id: number;
  status: "DRAFT" | "PLACED";
  subtotal: string;
  delivery_mode: DeliveryMode;
  delivery_fee: string;
  total: string;
  public_token: string;
  delivery_address_snapshot: Partial<OrderAddressSnapshot>;
};

export type CustomerOrder = Omit<OrderResponse, "public_token" | "status"> & {
  status: string;
  created_at: string;
  items: {
    product_id: number;
    product_name: string;
    qty: string;
    unit_price: string;
    line_total: string;
    item_status: string;
  }[];
};

export type WishlistItem = {
  id: number;
  product: Product;
  created_at: string;
};
