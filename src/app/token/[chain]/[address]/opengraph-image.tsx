import { ImageResponse } from "next/og";
import { OG_SIZE, OgFrame, OgHome, OgPill } from "@/components/OgCard";
import { fmt } from "@/lib/engine/classify";
import { isOfficial } from "@/lib/official";
import { logoData, tokenPreview } from "@/lib/preview";

export const runtime = "nodejs";
export const alt = "Clarp: is this token a larp? Tap for the full check.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain, address } = await params;
  const own = isOfficial(chain, address);
  const t = await tokenPreview(address);
  const headers = { "cache-control": "public, max-age=300, s-maxage=300" };
  if (!t) return new ImageResponse(<OgHome />, { ...size, headers });
  const logo = await logoData(t.image);
  return new ImageResponse(
    (
      <OgFrame>
        <div style={{ display: "flex", alignItems: "center", gap: 44, maxWidth: 1060 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={200} height={200} alt="" style={{ borderRadius: 999, objectFit: "cover" }} />
          ) : (
            <div style={{ width: 200, height: 200, flexShrink: 0, borderRadius: 999, background: "#1f5bd8", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 72, fontWeight: 700 }}>{[...t.symbol.slice(1)].slice(0, 2).join("").toUpperCase()}</div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: t.name.length > 16 ? 60 : 80, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}>{t.name}</div>
            <div style={{ marginTop: 12, fontSize: 38, color: "rgba(255,255,255,.75)" }}>{`${t.symbol}${t.marketCap ? ` · $${fmt(t.marketCap)} mc` : ""}`}</div>
          </div>
        </div>
        <div style={{ marginTop: 50, fontSize: 46, fontWeight: 600 }}>{own ? "The official Clarp token" : "Is it a larp?"}</div>
        {!own && <OgPill />}
      </OgFrame>
    ),
    { ...size, headers },
  );
}
