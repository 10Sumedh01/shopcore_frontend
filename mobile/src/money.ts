import type { CartItem } from "./types";

const DECIMAL_PATTERN = /^(\d+)(?:\.(\d*))?$/;

export function decimalToScaled(value: string, places: number): bigint | null {
  const match = DECIMAL_PATTERN.exec(value.trim());
  if (!match) return null;

  const fraction = match[2] ?? "";
  if (fraction.length > places) return null;

  const factor = 10n ** BigInt(places);
  return BigInt(match[1]) * factor + BigInt(fraction.padEnd(places, "0") || "0");
}

export function formatScaled(value: bigint, places: number): string {
  const factor = 10n ** BigInt(places);
  const whole = value / factor;
  const fraction = (value % factor).toString().padStart(places, "0");
  return `${whole}.${fraction}`;
}

export function formatQuantity(value: string): string {
  const scaled = decimalToScaled(value, 3);
  if (scaled === null) return value;
  return formatScaled(scaled, 3).replace(/0+$/, "").replace(/\.$/, "");
}

export function formatINR(cents: bigint): string {
  const rupees = cents / 100n;
  const paise = (cents % 100n).toString().padStart(2, "0");
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(rupees);
  return `${formatted}.${paise}`;
}

export function lineTotalCents(price: string, quantity: string): bigint | null {
  const priceCents = decimalToScaled(price, 2);
  const quantityMilli = decimalToScaled(quantity, 3);
  if (priceCents === null || quantityMilli === null) return null;
  const numerator = priceCents * quantityMilli;
  const quotient = numerator / 1000n;
  const remainder = numerator % 1000n;
  if (remainder * 2n > 1000n) return quotient + 1n;
  if (remainder * 2n < 1000n) return quotient;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

export function cartSubtotalCents(items: CartItem[]): bigint | null {
  let total = 0n;
  for (const item of items) {
    const line = lineTotalCents(item.product.price, item.quantity);
    if (line === null) return null;
    total += line;
  }
  return total;
}

export function formatPhoneInput(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "").slice(0, 16);
}
