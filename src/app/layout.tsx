import type { Metadata, Viewport } from "next";
import { createHash } from "node:crypto";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import { I18nProvider } from "@/lib/i18n";
import { getSession } from "@/utils/auth";
import { cookies } from "next/headers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" });

export const metadata: Metadata = {
  title: "LineWise",
  description: "Scan receipts, verify line items and track spend.",
  manifest: "/manifest.json",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon-180x180.png" },
  metadataBase: new URL("https://linewise-page.vercel.app"),
  openGraph: {
    title: "LineWise",
    description: "Scan receipts, verify line items and track spend.",
    images: [{ url: "/og-image-light-1200x630.png", width: 1200, height: 630 }],
  },
};

export const viewport: Viewport = {
  themeColor: "#1D4ED8",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const user_agent_id = cookieStore.get("user_agent_id")?.value;
  const { token, identity } = (await getSession()) ?? {};
  const sessionKey = token ? createHash("sha256").update(token).digest("hex") : "anonymous";
  const account = identity ? createHash("sha256").update(String(identity)).digest("hex") : sessionKey;

  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="font-sans">
        <Providers key={sessionKey} user_agent_id={user_agent_id}>
          <I18nProvider account={account}>{children}</I18nProvider>
        </Providers>
      </body>
    </html>
  );
}
