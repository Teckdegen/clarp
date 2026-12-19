import { ImageResponse } from "next/og";
import { siteHost } from "@/lib/site";

export const alt = "Clarp: is it a larp? Check any Clanker v5 token before you buy.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// the stepped-bars mark, same shapes as the in-app logo
const STEP = "M10.4 17H19.6Q22 17 22 19.4V19.5Q22 21.5 24 21.5H36.6Q39 21.5 39 23.9V26.1Q39 28.5 36.6 28.5H19.4Q17 28.5 17 26.1V26Q17 24 15 24H10.4Q8 24 8 21.6V19.4Q8 17 10.4 17Z";
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><linearGradient id="w" x1="6" y1="6" x2="42" y2="44" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9d9ff"/></linearGradient><linearGradient id="b" x1="14" y1="5" x2="30" y2="12" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7fb0ff"/><stop offset="1" stop-color="#1f5bd8"/></linearGradient></defs><g transform="skewX(-14) translate(8 0)"><rect x="13" y="5" width="14" height="7" rx="2.4" fill="url(#b)"/><g fill="url(#w)"><path d="${STEP}"/><path d="${STEP}" transform="translate(-4 14)"/></g></g></svg>`;
const markSrc = `data:image/svg+xml;base64,${Buffer.from(mark).toString("base64")}`;

// vertical ribs like the site background
const ribs = Array.from({ length: 60 }, (_, i) => {
  const x = i * 20 + ((i * 37) % 9);
  const w = 3 + ((i * 13) % 10);
  const o = 0.08 + ((i * 7) % 10) / 40;
  return { x, w, o };
});

export default function Image() {
  const host = siteHost();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "linear-gradient(180deg, #3d5277 0%, #142036 45%, #05070c 60%, #2b3648 100%)",
          fontFamily: "sans-serif",
          color: "#fff",
        }}
      >
        {ribs.map((r, i) => (
          <div key={i} style={{ position: "absolute", top: 0, bottom: 0, left: r.x, width: r.w, background: `rgba(0,0,0,${r.o})` }} />
        ))}
        <div style={{ position: "absolute", left: 0, right: 0, top: 170, height: 300, background: "linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,.6) 40%, rgba(0,0,0,.6) 60%, rgba(0,0,0,0))" }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", height: "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={markSrc} width={120} height={120} alt="" />
          <div style={{ marginTop: 26, fontSize: 92, fontWeight: 700, letterSpacing: -3 }}>Is it a larp?</div>
          <div style={{ marginTop: 14, fontSize: 34, color: "rgba(255,255,255,.75)" }}>Check any Clanker v5 token before you buy.</div>
          {host && <div
            style={{
              marginTop: 44,
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "14px 30px",
              borderRadius: 999,
              background: "#1f5bd8",
              fontSize: 30,
              fontWeight: 600,
            }}
          >
            {host}
          </div>}
        </div>
      </div>
    ),
    { ...size },
  );
}
