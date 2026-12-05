export const LOCALES = ["fr", "en", "ar", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "locale";
export const RTL_LOCALES: Locale[] = ["ar"];
export const LOCALE_LABELS: Record<Locale, string> = { fr: "Français", en: "English", ar: "العربية", es: "Español" };
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);
export const TIME_ZONE = "Africa/Ndjamena";
