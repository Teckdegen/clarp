"use client";
// Dashboard pieces for the token page, in the soft light "Dragon" style:
// colored section circles + nav card, big stat cards, a glowing price chart, supply bars, a score ring, tables.
import { useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { usd } from "@/lib/format";
import type { TokenReport } from "@/lib/types";

const VIOLET = "#ffffff";
const INK = "#9b9b9b";
const CORAL = "#ff5f52";
const GREEN = "#40b66b";

export const money = (n?: number) => {
  if (n === undefined) return "—";
  const a = Math.abs(n);
  return `${n < 0 ? "-" : ""}$${a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1000 ? `${(a / 1000).toFixed(a >= 10_000 ? 0 : 1)}K` : Math.round(a)}`;
};

// ------------------------------------------------------------------ navigation

export interface NavItem<T extends string> {
  id: T;
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  count?: number;
}
export interface Circle<T extends string> {
  id: T;
  short: string;
  color: string;
  title: string;
}

export function SideNav<T extends string>({
  items,
  circles,
  value,
  onChange,
  header,
}: {
  items: NavItem<T>[];
  circles: Circle<T>[];
  value: T;
  onChange: (t: T) => void;
  header: ReactNode;
}) {
  return (
    <aside className="sticky top-[84px] hidden h-fit gap-4 lg:flex">
      {/* colored circles: one per scored area */}
      <div className="flex flex-col items-center gap-3 pt-[150px]">
        {circles.map((c) => (
          <button
            key={c.short}
            onClick={() => onChange(c.id)}
            title={c.title}
            className={`flex h-[52px] w-[52px] items-center justify-center rounded-full font-sans text-[17px] font-medium text-white transition hover:scale-105 ${value === c.id ? "ring-4 ring-white" : ""}`}
            style={{ background: c.color, boxShadow: `0 12px 26px -10px ${c.color}` }}
          >
            {c.short}
          </button>
        ))}
      </div>
      <div className="w-[248px] space-y-4">
        <div className="panel px-5 py-5">{header}</div>
        <nav className="panel space-y-1 p-3">
          {items.map((it) => {
            const on = value === it.id;
            const Icon = it.icon;
            return (
              <button
                key={it.id}
                onClick={() => onChange(it.id)}
                className={`flex w-full items-center gap-3 rounded-full py-1.5 pl-1.5 pr-3 text-left font-sans text-[14.5px] transition ${
                  on ? "bg-gradient-to-r from-[#ffffff] to-[#e5e5e5] text-white shadow-[0_14px_30px_-12px_rgba(255,255,255,.8)]" : "text-[var(--text)] hover:bg-[var(--panel-2)]"
                }`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${on ? "bg-white/20" : ""}`}>
                  <Icon size={17} strokeWidth={1.8} />
                </span>
                <span className="flex-1 truncate">{it.label}</span>
                {it.count !== undefined && it.count > 0 && (
                  <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11.5px] font-semibold ${on ? "bg-white text-[#ffffff]" : "bg-[var(--panel-2)] text-[var(--muted)]"}`}>
                    {it.count > 999 ? "999+" : it.count}
                  </span>
                )}
                {on && <ArrowRight size={15} />}
              </button>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}

export function MobileNav<T extends string>({ items, value, onChange }: { items: NavItem<T>[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
      {items.map((it) => {
        const on = value === it.id;
        const Icon = it.icon;
        return (
          <button
            key={it.id}
            onClick={() => onChange(it.id)}
            className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 font-sans text-[13.5px] font-medium transition ${
              on ? "bg-gradient-to-r from-[#ffffff] to-[#e5e5e5] text-white shadow-[0_10px_24px_-10px_rgba(255,255,255,.8)]" : "bg-white text-[var(--text)] shadow-[var(--shadow)]"
            }`}
          >
            <Icon size={15} />
            {it.label}
            {it.count !== undefined && it.count > 0 && <span className={on ? "text-white/75" : "text-[var(--muted)]"}>{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ cards

export function Chip({ children, tone = "violet" }: { children: ReactNode; tone?: "violet" | "coral" | "green" | "ink" }) {
  const c = tone === "coral" ? "bg-[#ff5f52] text-white" : tone === "green" ? "bg-[#40b66b] text-white" : tone === "ink" ? "bg-[#9b9b9b] text-white" : "bg-white text-[#131313]";
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 font-sans text-[12.5px] font-medium ${c}`}>{children}</span>;
}

export function StatCard({
  title,
  icon: Icon,
  value,
  suffix,
  chip,
  note,
  side,
  onClick,
  tone,
}: {
  title: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  value: string;
  suffix?: string;
  chip?: ReactNode;
  note?: ReactNode;
  side?: ReactNode;
  onClick?: () => void;
  tone?: "coral";
}) {
  return (
    <button onClick={onClick} className="panel group block w-full p-5 text-left transition hover:-translate-y-0.5 xl:p-6">
      <div className="flex items-center gap-3">
        <span className="truncate font-sans text-[18px] font-medium tracking-tight xl:text-[20px]">{title}</span>
        {chip}
        <ArrowUpRight size={18} className="ml-auto text-[var(--muted)] opacity-0 transition group-hover:opacity-100" />
      </div>
      <div className="mt-5 flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white xl:h-16 xl:w-16" style={{ background: tone === "coral" ? CORAL : INK }}>
          <Icon size={26} strokeWidth={1.7} />
        </span>
        <div className="min-w-0">
          <div className="flex items-baseline gap-1">
            <span className="truncate font-sans text-[36px] font-normal leading-none tracking-[-0.04em] xl:text-[44px]">{value}</span>
            {suffix && <span className="font-sans text-[16px] text-[var(--muted)] sm:text-[18px]">{suffix}</span>}
          </div>
        </div>
        {side && <div className="ml-auto hidden max-w-[150px] text-right font-sans text-[12px] leading-snug text-[var(--muted)] 2xl:block">{side}</div>}
      </div>
      {note && <div className="mt-4 font-sans text-[13px] leading-snug text-[var(--muted)]">{note}</div>}
    </button>
  );
}

export function PillToggle<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-full px-4 py-1.5 font-sans text-[13.5px] ring-1 transition ${value === o.id ? "bg-[#ffffff]/[0.08] text-[#ffffff] ring-[#ffffff]/60" : "text-[var(--text)] ring-[var(--line)] hover:ring-[#ffffff]/30"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ price chart

type Range = "1h" | "12h" | "24h" | "all";
const RANGE_S: Record<Range, number> = { "1h": 3600, "12h": 43200, "24h": 86400, all: Infinity };

export function PriceChart({ r }: { r: TokenReport }) {
  const all = r.traders?.chart?.candles ?? [];
  const [range, setRange] = useState<Range>("all");
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<SVGSVGElement>(null);
  const candles = useMemo(() => {
    if (!all.length || range === "all") return all;
    const end = all[all.length - 1].t;
    const c = all.filter((x) => x.t >= end - RANGE_S[range]);
    return c.length >= 3 ? c : all;
  }, [all, range]);
  const W = 760;
  const H = 280;
  const TOP = 18;
  const BOT = 200;
  const VTOP = 222;
  const VBOT = 272;
  const n = candles.length;
  const geo = useMemo(() => {
    if (n < 2) return null;
    const lo = Math.min(...candles.map((c) => c.l || c.c));
    const hi = Math.max(...candles.map((c) => c.h || c.c));
    const pad = (hi - lo) * 0.08 || hi * 0.05;
    const y = (p: number) => BOT - ((p - (lo - pad)) / (hi + pad - (lo - pad))) * (BOT - TOP);
    const x = (i: number) => (i / (n - 1)) * W;
    const vmax = Math.max(...candles.map((c) => c.v), 1);
    const line = candles.map((c, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(c.c).toFixed(1)}`).join(" ");
    return { x, y, vmax, line, area: `${line} L${W} ${BOT} L0 ${BOT} Z`, hi, lo };
  }, [candles, n]);
  const marks = useMemo(() => {
    if (!geo || !r.traders?.devTrades.length) return [];
    const first = candles[0].t;
    const last = candles[n - 1].t;
    const step = n > 1 ? (last - first) / (n - 1) : 1;
    return r.traders.devTrades
      .filter((d) => d.at >= first - step && d.at <= last + step)
      .map((d) => {
        const i = Math.max(0, Math.min(n - 1, Math.round((d.at - first) / step)));
        return { ...d, i, cx: geo.x(i), cy: geo.y(candles[i].c), rr: Math.max(4, Math.min(9, 3 + Math.log10(Math.max(10, d.usd)) * 1.4)) };
      });
  }, [geo, r.traders, candles, n]);

  const t = r.token;
  const first = candles[0];
  const lastC = candles[n - 1];
  const change = first && lastC ? (lastC.c / first.o - 1) * 100 : undefined;
  const ath = all.length ? Math.max(...all.map((c) => c.h)) : undefined;
  const fromAth = ath && lastC ? (lastC.c / ath - 1) * 100 : undefined;
  const h = hover !== null ? candles[hover] : undefined;
  const hoverMarks = hover !== null ? marks.filter((m) => m.i === hover) : [];

  const move = (e: React.MouseEvent) => {
    const el = box.current;
    if (!el || n < 2) return;
    const rect = el.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(fx * (n - 1)))));
  };

  return (
    <div className="panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 font-sans text-[15px] font-medium">
            <span className="h-4 w-4 rounded-[5px] bg-[#ffffff]" /> Price
            {change !== undefined && (
              <Chip tone={change >= 0 ? "violet" : "coral"}>
                {change >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                {Math.abs(change).toFixed(change > 999 ? 0 : 1)}%
              </Chip>
            )}
          </div>
          <div className="mt-3 font-sans text-[30px] font-normal leading-none tracking-[-0.04em]">{usd(h?.c ?? t.market.priceUsd)}</div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-sans text-[12.5px] text-[var(--muted)]">
            <span>MC {usd(t.market.marketCap)}</span>
            <span>Liq {usd(t.market.liquidityUsd)}</span>
            {ath !== undefined && <span>ATH {usd(ath)}</span>}
            {fromAth !== undefined && <span className={fromAth <= -80 ? "text-[#ff5f52]" : ""}>{fromAth.toFixed(0)}% from ATH</span>}
          </div>
        </div>
        <PillToggle<Range>
          value={range}
          onChange={setRange}
          options={[
            { id: "1h", label: "1h" },
            { id: "12h", label: "12h" },
            { id: "24h", label: "24h" },
            { id: "all", label: "All" },
          ]}
        />
      </div>

      {geo ? (
        <div className="relative mt-5">
          <svg ref={box} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[200px] w-full sm:h-[230px]" onMouseMove={move} onMouseLeave={() => setHover(null)}>
            <defs>
              <linearGradient id="pc-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={VIOLET} stopOpacity=".28" />
                <stop offset="1" stopColor={VIOLET} stopOpacity="0" />
              </linearGradient>
              <filter id="pc-glow" x="-10%" y="-30%" width="120%" height="160%">
                <feGaussianBlur stdDeviation="6" />
              </filter>
            </defs>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1="0" x2={W} y1={TOP + (BOT - TOP) * f} y2={TOP + (BOT - TOP) * f} stroke="rgba(22,24,48,.06)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={geo.area} fill="url(#pc-area)" />
            <path d={geo.line} fill="none" stroke={VIOLET} strokeWidth="6" strokeOpacity=".35" filter="url(#pc-glow)" vectorEffect="non-scaling-stroke" />
            <path d={geo.line} fill="none" stroke={VIOLET} strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {candles.map((c, i) => {
              const bh = Math.max(1, (c.v / geo.vmax) * (VBOT - VTOP));
              const bw = Math.max(1, (W / n) * 0.62);
              return <rect key={c.t} x={geo.x(i) - bw / 2} y={VBOT - bh} width={bw} height={bh} rx={Math.min(2, bw / 2)} fill={hover === i ? VIOLET : c.c >= c.o ? "#6b6b6b" : "#2a2a2a"} />;
            })}
            {hover !== null && <line x1={geo.x(hover)} x2={geo.x(hover)} y1={TOP} y2={VBOT} stroke={VIOLET} strokeOpacity=".35" vectorEffect="non-scaling-stroke" />}
          </svg>
          {/* markers + hover dot in HTML so they stay round on a stretched chart */}
          <div className="pointer-events-none absolute inset-0">
            {marks.map((m, k) => (
              <span
                key={k}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                style={{ left: `${(m.cx / W) * 100}%`, top: `${(m.cy / H) * 100}%`, width: m.rr * 2, height: m.rr * 2, background: m.kind === "sell" ? CORAL : GREEN }}
              />
            ))}
            {h && hover !== null && (
              <>
                <span
                  className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ffffff] ring-4 ring-[#ffffff]/20"
                  style={{ left: `${(geo.x(hover) / W) * 100}%`, top: `${(geo.y(h.c) / H) * 100}%` }}
                />
                <div
                  className="absolute top-2 w-[188px] rounded-2xl bg-white p-3 font-sans text-[12px] shadow-[0_18px_40px_-12px_rgba(30,20,60,.35)] ring-1 ring-[var(--line)]"
                  style={{ left: `${Math.min(74, Math.max(0, (geo.x(hover) / W) * 100 + 2))}%` }}
                >
                  <div className="font-medium">{new Date(h.t * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
                  <div className="mt-1.5 grid grid-cols-2 gap-y-1 text-[var(--muted)]">
                    <span>Close</span>
                    <span className="text-right text-[var(--text)]">{usd(h.c)}</span>
                    <span>High</span>
                    <span className="text-right text-[var(--text)]">{usd(h.h)}</span>
                    <span>Volume</span>
                    <span className="text-right text-[var(--text)]">{money(h.v)}</span>
                  </div>
                  {hoverMarks.map((m, k) => (
                    <div key={k} className={`mt-1.5 font-medium ${m.kind === "sell" ? "text-[#ff5f52]" : "text-[#40b66b]"}`}>
                      Dev {m.kind === "sell" ? "sold" : "bought"} {money(m.usd)}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 font-sans text-[12.5px] text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-[#ffffff]" /> price ({r.traders?.chart?.frame} candles)</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2 rounded-sm bg-[#6b6b6b]" /> volume</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#40b66b]" /> dev bought</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#ff5f52]" /> dev sold</span>
          </div>
        </div>
      ) : (
        <div className="mt-6 flex h-[200px] items-center justify-center rounded-3xl bg-[var(--panel-2)] font-sans text-[14px] text-[var(--muted)]">No price history yet</div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ supply bars (Worldwide / My country style)

export function SupplyCard({ r }: { r: TokenReport }) {
  const [mode, setMode] = useState<"supply" | "profit">("supply");
  const h = r.holders;
  const t = r.traders;
  const rows =
    mode === "supply" && h
      ? [
          { k: "Top 10", v: h.top10ExInfra, c: VIOLET },
          { k: "Linked", v: h.linkedPercent, c: "#b3b3b3" },
          { k: "Snipers", v: h.sniperHeldPercent ?? 0, c: "#6b6b6b" },
          { k: "Dev", v: h.devPercent, c: INK },
        ]
      : (t?.top ?? []).slice(0, 4).map((w, i) => ({
          k: `${w.address.slice(0, 6)}…`,
          v: t && t.totalProfit > 0 ? (Math.max(0, w.pnlUsd) / t.totalProfit) * 100 : 0,
          c: w.role === "dev" || w.links.length ? CORAL : i === 3 ? INK : [VIOLET, "#b3b3b3", "#6b6b6b"][i],
        }));
  const scale = Math.max(50, ...rows.map((x) => x.v));
  const legend = h
    ? [
        { k: "Bundled", v: h.bundle?.heldPercent ?? 0, safe: false },
        { k: "Fresh wallets", v: h.fresh?.percent ?? 0, safe: false },
        { k: "Dev handed out", v: h.devDistribution?.heldPercent ?? 0, safe: false },
        { k: "Pool & lockers", v: Math.max(0, h.top10Percent - h.top10ExInfra), safe: true },
      ]
    : [];
  return (
    <div className="panel overflow-hidden">
      <div className="p-6 sm:p-7">
        <div className="grid grid-cols-2 rounded-full bg-[var(--panel-2)] p-1">
          {(["supply", "profit"] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`rounded-full py-2 font-sans text-[14px] transition ${mode === m ? "bg-white text-[#ffffff] shadow-[var(--shadow)]" : "text-[var(--text)]"}`}>
              {m === "supply" ? "Who holds" : "Who profited"}
            </button>
          ))}
        </div>
        <div className="mt-6 space-y-5">
          {rows.map((x) => (
            <div key={x.k} className="grid grid-cols-[84px_1fr_52px] items-center gap-3 font-sans text-[14.5px]">
              <span className="truncate">{x.k}</span>
              <div className="h-3 rounded-full bg-[var(--panel-2)]">
                <div className="h-full rounded-full" style={{ width: `${Math.max(2, (x.v / scale) * 100)}%`, background: x.c }} />
              </div>
              <span className="text-right text-[13px] text-[var(--muted)]">{x.v.toFixed(1)}%</span>
            </div>
          ))}
          {!rows.length && <div className="font-sans text-[14px] text-[var(--muted)]">No data yet.</div>}
        </div>
        <div className="ml-[96px] mr-[64px] mt-3 flex justify-between font-sans text-[12px] text-[var(--muted)]">
          <span>0%</span>
          <span>{Math.round(scale / 2)}%</span>
          <span>{Math.round(scale)}%</span>
        </div>
      </div>
      {h && (
        <div className="grid grid-cols-[1fr_auto] border-t line">
          <div className="space-y-2.5 p-6 sm:p-7">
            {legend.map((x) => (
              <div key={x.k} className="flex items-center gap-2.5 font-sans text-[14px]">
                <span className={`h-[18px] w-[18px] rounded-full border-2 ${x.v >= 5 && !x.safe ? "border-[#ff5f52]" : "border-[#ffffff]"}`} />
                <span>{x.k}</span>
                <span className={x.v >= 5 && !x.safe ? "text-[#ff5f52]" : "text-[#ffffff]"}>- {x.v.toFixed(1)}%</span>
              </div>
            ))}
          </div>
          <div className="flex flex-col justify-center border-l line px-6 sm:px-7">
            <div className="font-sans text-[44px] font-normal leading-none tracking-[-0.04em]">{(h.holderCount ?? 0).toLocaleString()}</div>
            <div className="mt-1 font-sans text-[13px] text-[var(--muted)]">holders</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ score ring ("Deep statics" style)

export function ScoreRingCard({ r, onJump }: { r: TokenReport; onJump: (id: "holders" | "dev" | "tech") => void }) {
  const s = r.scores;
  const arcs = [
    { k: "Overall", v: s.total, rad: 98, w: 10, c: VIOLET },
    { k: "Holders", v: s.holders ?? 0, rad: 80, w: 9, c: INK },
    { k: "Dev", v: s.dev ?? 0, rad: 63, w: 8, c: "#6b6b6b" },
  ];
  const label: Record<string, string> = { "LOOKS LEGIT": "Looks legit", MIXED: "Mixed signals", SKETCHY: "Sketchy", "LIKELY RUG": "Likely a rug" };
  return (
    <div className="panel p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <span className="font-sans text-[15.5px] font-medium tracking-tight">Clarp score</span>
        <span className="grid grid-cols-2 gap-1">
          {[VIOLET, "#b3b3b3", "#6b6b6b", VIOLET].map((c, i) => (
            <span key={i} className="h-2.5 w-2.5 rounded-full" style={{ background: c, opacity: 1 - i * 0.15 }} />
          ))}
        </span>
      </div>
      <div className="relative mx-auto mt-4 aspect-square w-full max-w-[250px]">
        <svg viewBox="0 0 220 220" className="h-full w-full -rotate-90">
          {arcs.map((a) => {
            const len = 2 * Math.PI * a.rad;
            return (
              <g key={a.k}>
                <circle cx="110" cy="110" r={a.rad} fill="none" stroke="rgba(22,24,48,.05)" strokeWidth={a.w} />
                <circle cx="110" cy="110" r={a.rad} fill="none" stroke={a.c} strokeWidth={a.w} strokeLinecap="round" strokeDasharray={`${(Math.max(1, a.v) / 100) * len} ${len}`} />
              </g>
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`font-sans text-[54px] font-normal leading-none tracking-[-0.05em] ${s.verdict === "LIKELY RUG" ? "text-[#ff5f52]" : ""}`}>{s.total}</span>
          <span className="mt-1 font-sans text-[13px] font-medium">{label[s.verdict] ?? s.verdict}</span>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2">
        {(
          [
            ["Holders", s.holders, INK, "holders"],
            ["Dev", s.dev, "#6b6b6b", "dev"],
            ["Tech", s.tech, "#b3b3b3", "tech"],
          ] as const
        ).map(([k, v, c, j]) => (
          <button key={k} onClick={() => onJump(j)} className="rounded-2xl bg-[var(--panel-2)] px-3 py-2.5 text-left transition hover:ring-1 hover:ring-[#ffffff]/30">
            <div className="flex items-center gap-1.5 font-sans text-[12px] text-[var(--muted)]">
              <span className="h-2 w-2 rounded-full" style={{ background: c }} />
              {k}
            </div>
            <div className="mt-0.5 font-sans text-[20px] tracking-tight">{v ?? "—"}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ flags ("Tracking firewall" style)

export function FlagsCard({ r, onJump }: { r: Pick<TokenReport, "findings">; onJump: () => void }) {
  const [sev, setSev] = useState<"red" | "yellow" | "green">("red");
  const counts = { red: 0, yellow: 0, green: 0 } as Record<string, number>;
  for (const f of r.findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;
  const list = r.findings.filter((f) => f.severity === sev).slice(0, 6);
  return (
    <div className="panel flex flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-sans text-[15.5px] font-medium leading-tight tracking-tight">What we found</div>
          <div className="mt-1 font-sans text-[12.5px] text-[var(--muted)]">{r.findings.length} checks flagged something</div>
        </div>
        <button onClick={onJump} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ring-[var(--line)] transition hover:ring-[#ffffff]/40">
          <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        {(
          [
            ["red", `${counts.red} Red flags`],
            ["yellow", `${counts.yellow} Warnings`],
            ["green", `${counts.green} Good`],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setSev(k)}
            className={`rounded-full px-3 py-1.5 font-sans text-[12.5px] ring-1 transition ${sev === k ? (k === "red" ? "bg-[#ff5f52] text-white ring-[#ff5f52]" : "bg-white text-[#131313] ring-[#ffffff]") : "ring-[var(--line)] hover:ring-[#ffffff]/30"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {list.map((f, i) => (
          <li key={i} className="flex gap-2.5 font-sans text-[13px] leading-snug">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${sev === "red" ? "bg-[#ff5f52]" : sev === "green" ? "bg-[#40b66b]" : "bg-[#f7a531]"}`} />
            {f.text}
          </li>
        ))}
        {!list.length && <li className="font-sans text-[14px] text-[var(--muted)]">Nothing here.</li>}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ top traders table

export function TopTradersCard({ r, onJump }: { r: TokenReport; onJump: () => void }) {
  const t = r.traders;
  if (!t) return null;
  const sources = new Set(t.distributors.map((d) => d.address));
  const rows = [...t.top.slice(0, 7), ...t.biggestLosers.slice(0, 2)];
  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between p-6 pb-4 sm:p-7 sm:pb-4">
        <div>
          <div className="font-sans text-[15.5px] font-medium tracking-tight">Who made money</div>
          <div className="mt-0.5 font-sans text-[13px] text-[var(--muted)]">
            {money(t.totalProfit)} won · {money(t.totalLoss)} lost · {t.wallets} traders
          </div>
        </div>
        <button onClick={onJump} className="flex h-10 w-10 items-center justify-center rounded-full ring-1 ring-[var(--line)] transition hover:ring-[#ffffff]/40">
          <ArrowUpRight size={17} />
        </button>
      </div>
      <table className="w-full font-sans text-[13.5px]">
        <thead>
          <tr className="text-left text-[12px] text-[var(--muted)]">
            <th className="px-6 pb-2 font-normal sm:px-7">Wallet</th>
            <th className="pb-2 text-right font-normal">PnL</th>
            <th className="hidden pb-2 text-right font-normal sm:table-cell">ROI</th>
            <th className="px-6 pb-2 text-right font-normal sm:px-7">Tie</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => {
            const tied = sources.has(w.address) || w.role === "dev" || w.role === "split" || w.links.some((x) => /dev|holder|top trader|same token source/.test(x));
            return (
              <tr key={w.address} className="border-t line">
                <td className="px-6 py-2.5 sm:px-7">
                  <span className="mono rounded-lg bg-[var(--panel-2)] px-2 py-1 text-[12.5px]">
                    {w.address.slice(0, 6)}…{w.address.slice(-4)}
                  </span>
                </td>
                <td className={`py-2.5 text-right font-medium ${w.pnlUsd >= 0 ? "text-[#40b66b]" : "text-[#ff5f52]"}`}>
                  {money(w.pnlUsd)} {w.pnlUsd >= 0 ? "↑" : "↓"}
                </td>
                <td className="hidden py-2.5 text-right text-[var(--muted)] sm:table-cell">{w.roi !== undefined && w.buyUsd >= 20 ? `${Math.round(w.roi * 100)}%` : "—"}</td>
                <td className="px-6 py-2.5 text-right sm:px-7">
                  {tied ? <Chip tone="coral">{w.role === "dev" ? "dev" : sources.has(w.address) ? "splitter" : "insider"}</Chip> : <span className="text-[var(--muted)]">—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ trading activity bars

export function ActivityCard({ r }: { r: TokenReport }) {
  const w = r.flow?.windows ?? [];
  if (!w.length) return null;
  const max = Math.max(1, ...w.map((x) => Math.max(x.buys, x.sells)));
  const name: Record<string, string> = { m5: "5 min", h1: "1 hour", h6: "6 hours", h24: "24 hours" };
  return (
    <div className="panel p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <span className="font-sans text-[15.5px] font-medium tracking-tight">Buys vs sells</span>
        <span className="flex gap-3 font-sans text-[12.5px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#ffffff]" />buys</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#9b9b9b]" />sells</span>
        </span>
      </div>
      <div className="mt-5 space-y-4">
        {w.map((x) => (
          <div key={x.key}>
            <div className="mb-1.5 flex justify-between font-sans text-[13px]">
              <span>{name[x.key] ?? x.key}</span>
              <span className="text-[var(--muted)]">
                {x.buyers} buyers · {x.sellers} sellers{x.volumeUsd !== undefined ? ` · ${money(x.volumeUsd)}` : ""}
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-2.5 rounded-full bg-[var(--panel-2)]">
                <div className="h-full rounded-full bg-[#ffffff]" style={{ width: `${(x.buys / max) * 100}%` }} />
              </div>
              <div className="h-2.5 rounded-full bg-[var(--panel-2)]">
                <div className="h-full rounded-full bg-[#9b9b9b]" style={{ width: `${(x.sells / max) * 100}%` }} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
