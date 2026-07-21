import type { Metadata } from "next";
import { Geist, Geist_Mono, Fraunces } from "next/font/google";
import Link from "next/link";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Display face for the landing page only — restrained use, headlines only.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DDRP v2 — Verified-Delivery Relief Escrow",
  description: "A quorum of independent attestors releases relief funds. No single party holds an override key.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <Providers>
          <header className="border-b border-border">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
              <Link href="/" className="flex items-baseline gap-2">
                <span className="text-lg font-semibold tracking-tight">DDRP</span>
                <span className="font-mono text-xs text-muted">v2</span>
              </Link>
              <div className="flex items-center gap-6">
                <Link href="/dashboard" className="text-sm text-muted transition-colors hover:text-foreground">
                  Dashboard
                </Link>
                <Link href="/create" className="text-sm text-muted transition-colors hover:text-foreground">
                  Create commitment
                </Link>
                <ConnectButton />
              </div>
            </div>
          </header>
          <main className="flex flex-1 flex-col">{children}</main>
          <footer className="border-t border-border px-6 py-4 text-xs text-muted">
            Base Sepolia · testnet demo · no admin key, no upgrade path
          </footer>
        </Providers>
      </body>
    </html>
  );
}
