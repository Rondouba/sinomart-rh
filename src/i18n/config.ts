export const LOCALES = ["fr", "en", "zh", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "locale";
/** Aucune langue de droite à gauche depuis le remplacement de l'arabe par le chinois (v3.1) ; le support reste en place. */
export const RTL_LOCALES: Locale[] = [];
export const LOCALE_LABELS: Record<Locale, string> = { fr: "Français", en: "English", zh: "中文", es: "Español" };
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);
export const TIME_ZONE = "Africa/Ndjamena";
