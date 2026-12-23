"use client";
// Token page pieces in a quiet dark "token page" style: big price + chart on the left,
// a check panel on the right, plain stats, volume split, and text tabs over tables.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, Check, ChevronDown, ChevronRight, Copy, ExternalLink, Globe, MoreHorizontal, Share2 } from "lucide-react";
import { chainByKey, explorerTx } from "@/lib/chains";
import { ago, shortAddr, usd } from "@/lib/format";
import type { DevTrade, TokenReport } from "@/lib/types";

const GREEN = "#40b66b";
const RED = "#ff5f52";

export const money = (n?: number) => {
  if (n === undefined || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1000 ? `${(a / 1000).toFixed(1)}K` : a.toFixed(a < 10 ? 2 : 0);
  return `${n < 0 ? "-" : ""}$${s}`;
};

/** Profit for a group of wallets: "none" when nothing was made (negative usually means tokens moved out, not a loss). */
export const profit = (n?: number) => (n !== undefined && Number.isFinite(n) && n > 0 ? money(n) : "none");

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Token picture; falls back to coloured initials so there is always something. */
export function Avatar({ src, name, seed, size = 48 }: { src?: string; name?: string; seed: string; size?: number }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  const h = hash(seed);
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.08]"
      style={{ width: size, height: size, background: src && !bad ? "#222" : `linear-gradient(135deg, hsl(${h % 360} 70% 55%), hsl(${(h >> 9) % 360} 70% 40%))` }}
    >
      {src && !bad ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setBad(true)} />
      ) : (
        <span className="font-sans font-semibold text-white" style={{ fontSize: size * 0.36 }}>
          {(name ?? "?").replace(/^\$/, "").slice(0, 2).toUpperCase()}
        </span>
      )}
    </span>
  );
}

export function Tag({ children, tone }: { children: ReactNode; tone?: "red" | "green" }) {
  const c = tone === "red" ? "border-[#ff5f52]/30 text-[#ff5f52]" : tone === "green" ? "border-[#40b66b]/30 text-[#40b66b]" : "border-[var(--line)] text-[#cfcfcf]";
  return <span className={`inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 font-sans text-[11.5px] ${c}`}>{children}</span>;
}

function useOutside(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const f = () => close();
    window.addEventListener("click", f);
    return () => window.removeEventListener("click", f);
  }, [open, close]);
}

// ------------------------------------------------------------------ title block: logo, name, one score ring

const ringColor = (n: number) => (n < 40 ? RED : n >= 70 ? GREEN : "#f5a623");

export function ScoreRing({ score, label, size = 112, pending }: { score?: number; label?: string; size?: number; pending?: boolean }) {
  const R = 44;
  const L = 2 * Math.PI * R;
  const v = Math.max(0, Math.min(100, score ?? 0));
  const col = pending || score === undefined ? "#3a3a3a" : ringColor(v);
  return (
    <div className={`relative shrink-0 ${pending ? "animate-pulse" : ""}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" stroke="#262626" strokeWidth="9" />
        {score !== undefined && !pending && (
          <circle cx="50" cy="50" r={R} fill="none" stroke={col} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${Math.max(0.5, (v / 100) * L)} ${L}`} style={{ transition: "stroke-dasharray .8s ease" }} />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-sans font-medium leading-none tracking-[-0.03em]" style={{ fontSize: size * 0.3, color: score === undefined || pending ? "#6b6b6b" : col }}>
          {score === undefined || pending ? "··" : score}
        </span>
        {label && (
          <span className="mt-1 max-w-[80%] truncate text-center font-sans leading-tight text-[var(--muted)]" style={{ fontSize: Math.max(9.5, size * 0.095) }}>
            {label}
          </span>
        )}
      </div>
    </div>
  );
}

export function TokenHero({ name, symbol, image, seed, ring, actions }: { name: string; symbol?: string; image?: string; seed: string; ring: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center gap-4 sm:gap-6">
      <span className="sm:hidden">
        <Avatar src={image} name={symbol ?? name} seed={seed} size={60} />
      </span>
      <span className="hidden sm:inline-flex">
        <Avatar src={image} name={symbol ?? name} seed={seed} size={88} />
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 break-words font-sans text-[24px] font-semibold leading-tight sm:truncate tracking-[-0.03em] sm:text-[40px]">{name}</h1>
        {symbol && <div className="mt-0.5 font-sans text-[14px] text-[var(--muted)] sm:text-[17px]">{symbol}</div>}
        {actions && <div className="mt-3">{actions}</div>}
      </div>
      {ring}
    </div>
  );
}

// ------------------------------------------------------------------ toggles

export function Seg<T extends string>({ options, value, onChange, small }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void; small?: boolean }) {
  return (
    <div className="inline-flex items-center rounded-full border line p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-full font-sans transition ${small ? "h-6 px-2.5 text-[11.5px]" : "h-7 px-3 text-[12px]"} ${value === o.id ? "bg-white/[0.12] text-white" : "text-[var(--muted)] hover:text-white"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ price + chart

type Range = "1h" | "1d" | "1w" | "all";
const RANGE_S: Record<Range, number> = { "1h": 3600, "1d": 86400, "1w": 604800, all: Infinity };

function niceTicks(lo: number, hi: number, n = 6) {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(hi - ((hi - lo) * i) / (n - 1));
  return out;
}

/** What the dev did at one dot on the chart. Always opens downward, so the price up top stays readable. */
function DevTradeCard({ r, trades, x, y }: { r: TokenReport; trades: DevTrade[]; x: number; y: number }) {
  const chain = chainByKey(r.token.chain);
  const now = r.token.market.priceUsd;
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute z-30 w-[236px] -translate-x-1/2 rounded-2xl border border-white/12 bg-[#0b0d12]/95 px-3.5 py-3 font-sans text-[12.5px] shadow-[0_24px_60px_-20px_rgba(0,0,0,.9)] backdrop-blur-2xl"
      style={{ left: `clamp(118px, ${x}%, calc(100% - 118px))`, top: `calc(${y}% + 14px)` }}
    >
      <div className="max-h-[220px] space-y-3 overflow-y-auto">
        {trades.map((d, k) => {
          const rows: [string, ReactNode][] = [
            ["Tokens", d.tokens !== undefined ? d.tokens.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 2 }) : undefined],
            ["Price then", d.tokens && d.usd ? usd(d.usd / d.tokens) : undefined],
            ["Worth now", d.tokens && now ? money(d.tokens * now) : undefined],
            ["Wallet", <Link key="w" href={`/address/${r.token.chain}/${d.wallet}`} className="hover:underline">{shortAddr(d.wallet)}</Link>],
            ["Time", new Date(d.at * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })],
          ];
          return (
            <div key={d.hash ? d.hash + k : k} className={k ? "border-t line pt-3" : ""}>
              <div className="flex items-baseline justify-between gap-3 text-[14px] font-medium">
                <span style={{ color: d.kind === "sell" ? RED : GREEN }}>{d.kind === "sell" ? "Dev sold" : d.launch ? "Dev bought at launch" : "Dev bought"}</span>
                <span>{d.usd ? money(d.usd) : "price unknown"}</span>
              </div>
              {rows.map(([label, v]) =>
                v === undefined ? null : (
                  <div key={label} className="mt-1.5 flex justify-between gap-3">
                    <span className="text-[var(--muted)]">{label}</span>
                    <span>{v}</span>
                  </div>
                ),
              )}
              {d.hash && chain && (
                <a href={explorerTx(chain, d.hash)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[#7fb0ff] hover:underline">
                  View transaction <ExternalLink size={11} />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PriceChart({ r }: { r: TokenReport }) {
  const all = r.traders?.chart?.candles ?? [];
  const [range, setRange] = useState<Range>("all");
  const [metric, setMetric] = useState<"price" | "volume">("price");
  const [hover, setHover] = useState<number | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  useOutside(pick !== null, () => setPick(null));
  const svg = useRef<SVGSVGElement>(null);
  const c = useMemo(() => {
    if (!all.length || range === "all") return all;
    const end = all[all.length - 1].t;
    const f = all.filter((x) => x.t >= end - RANGE_S[range]);
    return f.length >= 3 ? f : all;
  }, [all, range]);
  const n = c.length;
  const W = 600;
  const H = 230;
  const PAD = 10;
  const g = useMemo(() => {
    if (n < 2) return null;
    const vals = metric === "price" ? c.map((x) => x.c) : c.map((x) => x.v);
    const lo = metric === "price" ? Math.min(...c.map((x) => x.l || x.c)) : 0;
    const hi = metric === "price" ? Math.max(...c.map((x) => x.h || x.c)) : Math.max(...vals, 1e-12);
    const span = hi - lo || hi || 1;
    const top = hi + span * 0.04;
    const bot = metric === "price" ? Math.max(0, lo - span * 0.04) : 0;
    const x = (i: number) => (i / (n - 1)) * W;
    const y = (v: number) => PAD + (1 - (v - bot) / (top - bot)) * (H - PAD * 2);
    const line = c.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.c).toFixed(1)}`).join(" ");
    return { x, y, line, area: `${line} L${W} ${H} L0 ${H} Z`, ticks: niceTicks(bot, top), top, bot };
  }, [c, n, metric]);

  const first = c[0];
  const last = c[n - 1];
  const at = hover !== null ? c[hover] : last;
  const shown = metric === "price" ? at?.c ?? r.token.market.priceUsd : at?.v;
  const chg = first && at ? (at.c / first.o - 1) * 100 : r.token.market.change24h;
  const dev = (r.traders?.devTrades ?? []).filter((d) => first && last && d.at >= first.t && d.at <= last.t + 600);
  // one dot per candle, on the candle the trade happened in (quiet stretches have no candles, so never go by average spacing)
  const dots = new Map<number, DevTrade[]>();
  for (const d of dev) {
    let i = 0;
    while (i < n - 1 && c[i + 1].t <= d.at) i++;
    dots.set(i, [...(dots.get(i) ?? []), d]);
  }
  const dotColor = (ds: DevTrade[]) => {
    const sold = ds.some((d) => d.kind === "sell");
    return sold && ds.some((d) => d.kind === "buy") ? `linear-gradient(90deg, ${GREEN} 50%, ${RED} 50%)` : sold ? RED : GREEN;
  };
  const picked = pick !== null ? dots.get(pick) : undefined;
  // dots can sit close together, so a tap picks the nearest one, not whichever is drawn on top
  const pickDot = (e: React.MouseEvent, own: number) => {
    e.stopPropagation();
    const b = svg.current?.getBoundingClientRect();
    let i = own;
    if (b && g && e.detail > 0) {
      const far = (k: number) => Math.hypot(b.left + (g.x(k) / W) * b.width - e.clientX, b.top + (g.y(c[k].c) / H) * b.height - e.clientY);
      for (const k of dots.keys()) if (far(k) < far(i)) i = k;
    }
    setPick((cur) => (cur === i ? null : i));
  };
  const xLabels = n > 1 ? Array.from({ length: 6 }, (_, i) => c[Math.round((i / 5) * (n - 1))]) : [];
  const span = n > 1 ? last.t - first.t : 0;
  const fmtT = (t: number) => {
    const d = new Date(t * 1000);
    return span <= 2 * 86400 ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const fmtTick = (v: number) => (metric === "price" ? usd(v) : money(v));

  const move = (e: React.MouseEvent) => {
    const el = svg.current;
    if (!el || n < 2) return;
    const b = el.getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) / b.width) * (n - 1)))));
  };

  return (
    <div>
      <div className="font-sans text-[34px] font-medium leading-none tracking-[-0.03em] sm:text-[40px]">{metric === "price" ? usd(shown) : money(shown)}</div>
      <div className="mt-2 flex items-center gap-2 font-sans text-[13px]">
        {chg !== undefined && (
          <span className={`flex items-center gap-1 ${chg >= 0 ? "text-[#40b66b]" : "text-[#ff5f52]"}`}>
            <span className="text-[9px]">{chg >= 0 ? "▲" : "▼"}</span>
            {Math.abs(chg) >= 1000 ? `${(chg / 1000).toFixed(1)}K` : Math.abs(chg).toFixed(2)}%
          </span>
        )}
        <span className="text-[var(--muted)]">{hover !== null && at ? new Date(at.t * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : range === "all" ? "since launch" : `past ${range}`}</span>
      </div>

      {g ? (
        <div className="mt-5 grid grid-cols-[1fr_auto] gap-2">
          <div className="relative">
            <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[200px] w-full sm:h-[240px]" onMouseMove={move} onMouseLeave={() => setHover(null)}>
              <defs>
                <linearGradient id="uni-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#4c8dff" stopOpacity=".38" />
                  <stop offset="1" stopColor="#4c8dff" stopOpacity="0" />
                </linearGradient>
              </defs>
              {metric === "price" ? (
                <>
                  <path d={g.area} fill="url(#uni-area)" />
                  <path d={g.line} fill="none" stroke="#7fb0ff" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </>
              ) : (
                c.map((d, i) => {
                  const bw = Math.max(1, (W / n) * 0.7);
                  const y = g.y(d.v);
                  return <rect key={d.t} x={g.x(i) - bw / 2} y={y} width={bw} height={H - y} fill={hover === i ? "#fff" : d.c >= d.o ? "#40b66b" : "#ff5f52"} opacity={hover === null || hover === i ? 0.9 : 0.5} />;
                })
              )}
              {hover !== null && <line x1={g.x(hover)} x2={g.x(hover)} y1="0" y2={H} stroke="#fff" strokeOpacity=".25" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
            </svg>
            {/* same height as the chart, not the time labels under it, or every dot sinks below the line */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[200px] sm:h-[240px]">
              {metric === "price" &&
                [...dots].map(([i, ds]) => (
                  <button
                    key={i}
                    onClick={(e) => pickDot(e, i)}
                    aria-label={`Dev ${ds.length > 1 ? `made ${ds.length} trades` : ds[0].kind === "sell" ? "sold" : "bought"}, show details`}
                    aria-expanded={pick === i}
                    className="pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full"
                    style={{ left: `${(g.x(i) / W) * 100}%`, top: `${(g.y(c[i].c) / H) * 100}%` }}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ring-2 transition ${pick === i ? "scale-125 ring-white" : "ring-[#0b0d12]"}`} style={{ background: dotColor(ds) }} />
                  </button>
                ))}
              {metric === "price" && (
                <span
                  className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#131313] bg-white"
                  style={{ left: `${(g.x(hover ?? n - 1) / W) * 100}%`, top: `${(g.y((hover !== null ? c[hover] : last).c) / H) * 100}%` }}
                />
              )}
              {metric === "price" && pick !== null && picked && <DevTradeCard r={r} trades={picked} x={(g.x(pick) / W) * 100} y={(g.y(c[pick].c) / H) * 100} />}
            </div>
            <div className="mt-2 flex justify-between font-sans text-[11px] text-[var(--muted)]">
              {xLabels.map((d, i) => (
                <span key={i} className={i % 2 ? "hidden sm:inline" : ""}>
                  {fmtT(d.t)}
                </span>
              ))}
            </div>
          </div>
          <div className="flex h-[200px] flex-col justify-between py-1 text-right font-sans text-[11px] text-[var(--muted)] sm:h-[240px]">
            {g.ticks.map((v, i) => (
              <span key={i}>{fmtTick(v)}</span>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-5 flex h-[200px] items-center justify-center rounded-2xl border border-dashed line font-sans text-[13px] text-[var(--muted)]">No price history yet</div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Seg<Range>
          value={range}
          onChange={(x) => {
            setPick(null);
            setRange(x);
          }}
          options={[
            { id: "1h", label: "1H" },
            { id: "1d", label: "1D" },
            { id: "1w", label: "1W" },
            { id: "all", label: "All" },
          ]}
        />
        <div className="flex items-center gap-2">
          {dev.length > 0 && metric === "price" && (
            <span className="hidden items-center gap-3 font-sans text-[11.5px] text-[var(--muted)] sm:flex">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#40b66b]" />
                dev buy
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#ff5f52]" />
                dev sell
              </span>
            </span>
          )}
          <Seg<"price" | "volume">
            value={metric}
            onChange={(x) => {
              setPick(null);
              setMetric(x);
            }}
            options={[
              { id: "price", label: "Price" },
              { id: "volume", label: "Volume" },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ stats row

export function StatRow({ items }: { items: { k: string; v: ReactNode; tone?: "red" | "green" }[] }) {
  return (
    <div className="grid grid-cols-2 gap-y-5 sm:grid-cols-4">
      {items.map((it, i) => (
        <div key={it.k} className={`px-0 sm:px-4 ${i % 4 ? "sm:border-l line" : "sm:pl-0"} ${i % 2 ? "border-l line pl-4 sm:pl-4" : ""}`}>
          <div className="font-sans text-[12px] text-[var(--muted)]">{it.k}</div>
          <div className={`mt-1.5 font-sans text-[15px] font-medium ${it.tone === "red" ? "text-[#ff5f52]" : it.tone === "green" ? "text-[#40b66b]" : ""}`}>{it.v}</div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ volume split

export function VolumeSplit({ r }: { r: TokenReport }) {
  const f = r.flow;
  const wins = f?.windows ?? [];
  const [key, setKey] = useState(wins.find((w) => w.key === "h24") ? "h24" : wins[0]?.key ?? "h24");
  const [open, setOpen] = useState(false);
  useOutside(open, () => setOpen(false));
  if (!f) return null;
  const w = wins.find((x) => x.key === key);
  const name: Record<string, string> = { m5: "5m", h1: "1H", h6: "6H", h24: "1D" };
  const buyShare = f.buyUsd + f.sellUsd > 0 ? f.buyUsd / (f.buyUsd + f.sellUsd) : w && w.buys + w.sells ? w.buys / (w.buys + w.sells) : 0.5;
  return (
    <div>
      <div className="flex items-center gap-2 font-sans text-[12px] text-[var(--muted)]">
        Volume <span className="h-3 w-px bg-[var(--line)]" />
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-0.5 hover:text-white">
            {name[key] ?? key} <ChevronDown size={12} />
          </button>
          {open && (
            <div className="absolute left-0 top-6 z-20 w-24 rounded-xl border line bg-black/40 backdrop-blur-xl p-1">
              {wins.map((x) => (
                <button
                  key={x.key}
                  onClick={() => {
                    setKey(x.key);
                    setOpen(false);
                  }}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[#262626] hover:text-white"
                >
                  {name[x.key] ?? x.key}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-1.5 font-sans text-[22px] font-medium tracking-[-0.02em]">{money(w?.volumeUsd ?? r.token.market.volume24h)}</div>
      <div className="mt-3 flex h-1.5 gap-1">
        <div className="rounded-full bg-[#40b66b]" style={{ width: `${buyShare * 100}%` }} />
        <div className="flex-1 rounded-full bg-[#ff5f52]" />
      </div>
      <div className="mt-2 flex justify-between font-sans text-[11.5px]">
        <span className="flex items-center gap-3">
          <span className="text-[#40b66b]">{w ? `${w.buys.toLocaleString()} buys` : `${money(f.buyUsd)} bought`}</span>
          {w && <span className="text-[var(--muted)]">{w.buyers.toLocaleString()} buyers</span>}
        </span>
        <span className="flex items-center gap-3">
          {w && <span className="text-[var(--muted)]">{w.sellers.toLocaleString()} sellers</span>}
          <span className="text-[#ff5f52]">{w ? `${w.sells.toLocaleString()} sells` : `${money(f.sellUsd)} sold`}</span>
        </span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ about + link chips

/** The real X logo. */
export function XLogo({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/** A site's own logo (its favicon), falling back to a plain globe if it can't load. */
export function SiteIcon({ href, size = 16, fallback }: { href: string; size?: number; fallback?: ReactNode }) {
  const [bad, setBad] = useState(false);
  let host = "";
  try {
    host = new URL(href).hostname;
  } catch {}
  if (!host || bad) return <>{fallback ?? <Globe size={size - 2} />}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${host}&sz=64`}
      alt=""
      width={size}
      height={size}
      onError={() => setBad(true)}
      onLoad={(e) => {
        // a site with no icon comes back as a 16px stock globe: use our own instead
        if ((e.currentTarget.naturalWidth || 0) <= 16) setBad(true);
      }}
      className="shrink-0 rounded-[4px]"
      style={{ width: size, height: size }}
    />
  );
}

export function LinkChips({ links }: { links: { label: string; href: string; icon?: ReactNode }[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => (
        <a
          key={l.label}
          href={l.href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-full border line px-3.5 font-sans text-[12.5px] font-medium transition hover:bg-white/[0.06]"
        >
          {l.icon ?? <SiteIcon href={l.href} />}
          {l.label}
        </a>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ dev's other launches ("Related tokens")

export function DevLaunches({ r }: { r: TokenReport }) {
  const [f, setF] = useState<"all" | "bad" | "alive">("all");
  const list = (r.launches?.launches ?? []).filter((l) => l.address.toLowerCase() !== r.token.address.toLowerCase());
  const shown = list.filter((l) => (f === "all" ? true : f === "bad" ? l.status === "RUGGED" || l.status === "DEAD" : l.status === "ALIVE")).slice(0, 12);
  if (!list.length) return null;
  const tone: Record<string, string> = { RUGGED: "text-[#ff5f52]", DEAD: "text-[#ff5f52]", ALIVE: "text-[#40b66b]", TOO_NEW: "text-[var(--muted)]", UNKNOWN: "text-[var(--muted)]" };
  const word: Record<string, string> = { RUGGED: "rugged", DEAD: "dead", ALIVE: "alive", TOO_NEW: "new", UNKNOWN: "?" };
  return (
    <section>
      <h2 className="font-sans text-[20px] font-medium tracking-[-0.02em]">More from this dev</h2>
      <div className="mt-3 flex gap-1">
        {(
          [
            ["all", `All ${list.length}`],
            ["bad", `Rugged or dead ${list.filter((l) => l.status === "RUGGED" || l.status === "DEAD").length}`],
            ["alive", `Alive ${list.filter((l) => l.status === "ALIVE").length}`],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setF(k)} className={`h-8 rounded-full px-3 font-sans text-[12px] font-medium transition ${f === k ? "bg-white/[0.08] text-white" : "text-[var(--muted)] hover:text-white"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mt-3 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {shown.map((l) => (
          <Link key={l.chain + l.address} href={`/token/${l.chain}/${l.address}`} className="w-[150px] shrink-0 glass rounded-2xl p-3 transition hover:bg-white/[0.06]">
            <div className="flex items-center justify-between">
              <Avatar src={l.image} name={l.symbol ?? l.name} seed={l.address} size={36} />
              <span className={`font-sans text-[11px] ${tone[l.status]}`}>{word[l.status]}</span>
            </div>
            <div className="mt-3 truncate font-sans text-[13px] font-medium">{l.name ?? l.symbol ?? l.address.slice(0, 8)}</div>
            <div className="mt-0.5 flex items-center gap-1.5 font-sans text-[11.5px]">
              <span className="text-[var(--muted)]">peak {money(l.athMarketCap)}</span>
              {l.drawdown !== undefined && l.drawdown > 0.05 && <span className="text-[#ff5f52]">▼{Math.round(l.drawdown * 100)}%</span>}
            </div>
            {l.deployedAt && <div className="mt-0.5 font-sans text-[11px] text-[var(--muted)]">{ago(l.deployedAt)}</div>}
          </Link>
        ))}
        {!shown.length && <div className="py-6 font-sans text-[13px] text-[var(--muted)]">None.</div>}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ text tabs ("Pools  Transactions")

export function TextTabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={`shrink-0 font-sans text-[18px] font-medium tracking-[-0.02em] transition sm:text-[20px] ${value === t.id ? "text-white" : "text-[#6b6b6b] hover:text-[#b3b3b3]"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ the check panel ("Swap" box)

const VERDICT: Record<string, { text: string; cls: string }> = {
  "LOOKS LEGIT": { text: "Looks legit", cls: "bg-[#40b66b]/15 text-[#40b66b]" },
  MIXED: { text: "Mixed signals", cls: "bg-[#f5a623]/15 text-[#f5a623]" },
  SKETCHY: { text: "Sketchy", cls: "bg-[#ff5f52]/15 text-[#ff5f52]" },
  "LIKELY RUG": { text: "Likely a rug", cls: "bg-[#ff5f52]/15 text-[#ff5f52]" },
};
export const verdictOf = (v: string) => VERDICT[v] ?? { text: v, cls: "bg-white/[0.08] text-white" };

function Box({ label, children, right }: { label: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex items-center justify-between font-sans text-[12.5px] text-[var(--muted)]">
        <span>{label}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

/** How the score was added up: every finding that moved points, per part. */
function ScoreBreakdown({ r }: { r: TokenReport }) {
  const s = r.scores;
  const parts = [
    { id: "holders", name: "Holders", score: s.holders, start: 70, share: s.tech === null ? 50 : 40 },
    { id: "dev", name: "Dev", score: s.dev, start: 70, share: s.tech === null ? 50 : 40 },
    ...(s.tech === null ? [] : [{ id: "tech", name: "Tech", score: s.tech, start: 50, share: 20 }]),
  ];
  const mix = Math.round(parts.reduce((a, p) => a + p.score * p.share, 0) / 100);
  const weakest = Math.min(s.holders, s.dev);
  return (
    <Box label={`${parts.map((p) => `${p.name} ${p.share}%`).join(" · ")}`}>
      <div className={`mt-3 grid gap-x-8 gap-y-6 ${parts.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {parts.map((p) => {
          const rows = r.findings.filter((f) => f.part === p.id && f.points).sort((a, b) => a.points! - b.points!);
          return (
            <div key={p.id} className="min-w-0 font-sans text-[13px]">
              <div className="flex items-baseline justify-between text-[15px] font-medium">
                <span>{p.name}</span>
                <span>{p.score}</span>
              </div>
              <div className="mt-2 flex justify-between gap-3 text-[var(--muted)]">
                <span>Starts at</span>
                <span>{p.start}</span>
              </div>
              {rows.map((f, i) => (
                <div key={i} className="mt-2 flex justify-between gap-3 leading-snug">
                  <span className="min-w-0 break-words text-white/85">{f.text}</span>
                  <span className={`shrink-0 ${f.points! < 0 ? "text-[#ff5f52]" : "text-[#40b66b]"}`}>{f.points! > 0 ? `+${f.points}` : f.points}</span>
                </div>
              ))}
              {p.score === 0 && <div className="mt-2 text-[12px] text-[var(--muted)]">Can&apos;t go below 0.</div>}
            </div>
          );
        })}
      </div>
      <p className="mt-4 border-t line pt-3 font-sans text-[12.5px] leading-snug text-[var(--muted)]">
        That mixes to {mix}.{mix > weakest + 30 ? ` A token can't score more than 30 above its weakest of holders and dev (${weakest}).` : ""}
        {r.coverage?.missing.length ? " This scan was incomplete, so some points may be missing." : ""} Final score {s.total}.
      </p>
    </Box>
  );
}

export function CheckPanel({ r, onFindings, onTab }: { r: TokenReport; onFindings: () => void; onTab: (t: "holders" | "dev" | "tech" | "trading") => void }) {
  const [tab, setTab] = useState<"flags" | "money" | "score">("flags");
  const s = r.scores;
  const vd = verdictOf(s.verdict);
  const reds = r.findings.filter((f) => f.severity === "red");
  const warns = r.findings.filter((f) => f.severity === "yellow");
  const t = r.traders;
  const parts: { k: string; v?: number | null; go: "holders" | "dev" | "tech" }[] = [
    { k: "Holders", v: s.holders, go: "holders" },
    { k: "Dev", v: s.dev, go: "dev" },
    { k: "Tech", v: s.tech, go: "tech" },
  ];
  const devWin = t?.devProfit ?? t ? t.top.filter((w) => w.role === "dev").reduce((a, w) => a + Math.max(0, w.pnlUsd), 0) : 0;
  return (
    <section>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-sans text-[20px] font-medium tracking-[-0.02em]">What we found</h2>
        <div className="flex items-center gap-1">
        {(
          [
            ["flags", `Flags ${reds.length + warns.length}`],
            ["money", "Money"],
            ...(r.findings.some((f) => f.part) ? ([["score", "Score"]] as const) : []),
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-8 rounded-full px-3.5 font-sans text-[13px] font-medium transition ${tab === k ? "bg-white/[0.08] text-white" : "text-[var(--muted)] hover:text-white"}`}>
            {l}
          </button>
        ))}
        </div>
        <button onClick={onFindings} className="ml-auto font-sans text-[13px] text-[var(--muted)] transition hover:text-white">
          See all {r.findings.length} findings →
        </button>
      </div>
      <div className="mt-3">

      {tab === "flags" && (
        <Box label={`${reds.length} red · ${warns.length} warnings`}>
          <ul className="mt-3 gap-8 sm:columns-2">
            {[...reds, ...warns].slice(0, 14).map((f, i) => (
              <li key={i} className="mb-2.5 flex break-inside-avoid gap-2.5 font-sans text-[13px] leading-snug">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${f.severity === "red" ? "bg-[#ff5f52]" : "bg-[#f5a623]"}`} />
                {f.text}
              </li>
            ))}
            {!reds.length && !warns.length && <li className="font-sans text-[13px] text-[var(--muted)]">Nothing flagged.</li>}
          </ul>
        </Box>
      )}

      {tab === "score" && <ScoreBreakdown r={r} />}

      {tab === "money" && (
        <Box label="Who made money trading it">
          {t ? (
            <div className="mt-3 space-y-2.5 font-sans text-[13px]">
              {(
                [
                  ["Dev", devWin, devWin >= 1000],
                  ["Dev & tied wallets", t.insiderProfit, t.insiderProfit >= 1000],
                  ["Snipers", t.sniperProfit, false],
                  ["All winners", t.totalProfit, false],
                  ["All losers", -t.totalLoss, false],
                ] as const
              ).map(([k, v, bad]) => (
                <div key={k} className="flex justify-between">
                  <span className="text-[var(--muted)]">{k}</span>
                  <span className={bad ? "text-[#ff5f52]" : v < 0 && k === "All losers" ? "text-[#ff5f52]" : ""}>{k === "All losers" ? money(v) : profit(v)}</span>
                </div>
              ))}
              <div className="border-t line pt-2.5 text-[12px] text-[var(--muted)]">
                {t.linkedWinners} of the top {t.top.length} winners are tied to the dev or each other. {t.profitable} wallets up, {t.losing} down.
              </div>
              <button onClick={() => onTab("trading")} className="text-[12.5px] text-white hover:underline">
                See every trader →
              </button>
            </div>
          ) : (
            <p className="mt-3 font-sans text-[13px] text-[var(--muted)]">No trade data yet.</p>
          )}
        </Box>
      )}

      </div>
    </section>
  );
}
