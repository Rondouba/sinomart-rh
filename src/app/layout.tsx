import "@fontsource-variable/ibm-plex-sans";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { RTL_LOCALES, type Locale } from "@/i18n/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return {
    title: { default: "Sinomart RH", template: "%s · Sinomart RH" },
    description: t("appTagline"),
    applicationName: "Sinomart RH",
    manifest: "/manifest.webmanifest",
    icons: { icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/icons/favicon-32.png", type: "image/png", sizes: "32x32" }], apple: "/icons/apple-touch-icon.png" },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121417" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await getLocale()) as Locale;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const dir = RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
  return (
    <html lang={locale} dir={dir} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <ThemeProvider nonce={nonce}>
          <NextIntlClientProvider>
            {children}
            <Toaster position={dir === "rtl" ? "top-left" : "top-right"} richColors closeButton dir={dir} />
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
