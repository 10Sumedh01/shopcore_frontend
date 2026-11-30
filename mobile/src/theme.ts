import type { ShopBranding } from "./types";

export type Palette = {
  primary: string;
  dark: string;
  accent: string;
  background: string;
  ink: string;
  muted: string;
  line: string;
  card: string;
  danger: string;
};

export const DEFAULT_BRANDING: ShopBranding = {
  shop_name: "Shopcore",
  primary_color: "#214e3c",
  dark_primary_color: "#193d2f",
  accent_color: "#d7ed9b",
  background_color: "#f7f8f4",
  logo: "",
  min_order_value: "100.00",
};

function validHex(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export function paletteFor(branding: ShopBranding): Palette {
  return {
    primary: validHex(branding.primary_color, DEFAULT_BRANDING.primary_color),
    dark: validHex(branding.dark_primary_color, DEFAULT_BRANDING.dark_primary_color),
    accent: validHex(branding.accent_color, DEFAULT_BRANDING.accent_color),
    background: validHex(branding.background_color, DEFAULT_BRANDING.background_color),
    ink: "#172a22",
    muted: "#748078",
    line: "#e4e9e1",
    card: "#ffffff",
    danger: "#a74438",
  };
}
