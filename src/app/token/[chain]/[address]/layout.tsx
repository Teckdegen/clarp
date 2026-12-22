import type { Metadata } from "next";
import { tokenPreview } from "@/lib/preview";

export async function generateMetadata({ params }: { params: Promise<{ chain: string; address: string }> }): Promise<Metadata> {
  const t = await tokenPreview((await params).address);
  if (!t) return {};
  const title = `Is ${t.symbol} a larp?`;
  const description = `${t.name} on Clarp: the dev's past launches, who funded them, snipers, who took profit, and a score out of 100.`;
  return { title: `${title} · Clarp`, description, openGraph: { siteName: "Clarp", type: "website", title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default function TokenLayout({ children }: { children: React.ReactNode }) {
  return children;
}
