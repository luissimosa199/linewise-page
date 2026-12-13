import type { Metadata, Viewport } from "next";
import { createHash } from "node:crypto";
import { Inter } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import LoginLink from "@/components/LoginLink";
import { cookies } from "next/headers";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Linewise",
  description: "Analiza tus facturas de supermercado",
  icons: "/favicon.ico",
};

export const viewport: Viewport = {
  themeColor: "#ef4444",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const user_agent_id = cookieStore.get("user_agent_id")?.value;
  const token = cookieStore.get("token")?.value;
  const sessionKey = token ? createHash("sha256").update(token).digest("hex") : "anonymous";

  return (
    <html lang="es-419">
      <body className={inter.className}>
        <Providers key={sessionKey} user_agent_id={user_agent_id}><LoginLink />{children}</Providers>
      </body>
    </html>
  );
}
