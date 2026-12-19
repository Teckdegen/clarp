import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/Header";
import { Backdrop } from "@/components/Backdrop";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", weight: ["300", "400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "Clarp · the larp check for Clanker v5",
  description: "Local, rule-based checker for Clanker v5 tokens: launch config, holders, dev rug history across chains, funding traces, GitHub.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${outfit.variable}`}>
      <body className="min-h-screen">
        <Backdrop />
        <Header />
        <main className="relative z-10">{children}</main>
      </body>
    </html>
  );
}
