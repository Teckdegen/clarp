import type { Metadata } from "next";
import { OFFICIAL_LINE, OFFICIAL, isOfficial } from "@/lib/official";
import { tokenPreview } from "@/lib/preview";

export async function generateMetadata({ params }: { params: Promise<{ chain: string; address: string }> }): Promise<Metadata> {
  const { chain, address } = await params;
  const own = isOfficial(chain, address);
  const t = own ? undefined : await tokenPreview(address);
  if (!t && !own) return {};
  const title = t ? `Is ${t.symbol} a larp?` : `The official $${OFFICIAL.symbol}`;
  const description = !t ? OFFICIAL_LINE : `${t.name} on Clarp: the dev's past launches, who funded them, snipers, who took profit, and a score out of 100.`;
  return { title: `${title} · Clarp`, description, openGraph: { siteName: "Clarp", type: "website", title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default function TokenLayout({ children }: { children: React.ReactNode }) {
  return children;
}
