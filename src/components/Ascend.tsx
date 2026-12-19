"use client";
// Dashboard pieces in the "Ascend" style: pill top bar with the token as the profile, soft grey shells,
// white cards, one purple, striped pill bars, a gauge and small breakdown rings.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronDown, Copy, ExternalLink, Menu, Search, X } from "lucide-react";
import { ClarpLogo } from "./Shapes";
import { SearchModal } from "./Header";
import { money } from "./Dashboard";
import { usd } from "@/lib/format";
import type { TokenReport, TraderPnl } from "@/lib/types";

const P = "#ffffff";

// ------------------------------------------------------------------ token avatar (never blank)

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function TokenAvatar({ src, name, seed, size = 44 }: { src?: string; name?: string; seed: string; size?: number }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  const h = hash(seed);
  const a = `hsl(${h % 360} 85% 62%)`;
  const b = `hsl(${(h >> 9) % 360} 85% 55%)`;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full" style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})` }}>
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

// ------------------------------------------------------------------ top bar

export interface TopTab<T extends string> {
  id: T;
  label: string;
}

export function TopBar<T extends string>({
  tabs,
  more,
  value,
  onChange,
  profile,
  menu,
  link,
}: {
  tabs: TopTab<T>[];
  more: TopTab<T>[];
  value: T;
  onChange: (t: T) => void;
  profile: { src?: string; name: string; sub: string; seed: string };
  menu: { label: string; href: string }[];
  link?: string;
}) {
  const [search, setSearch] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [burger, setBurger] = useState(false);
  const moreActive = more.find((m) => m.id === value);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
      if (e.key === "Escape") setSearch(false);
    };
    const close = () => {
      setMoreOpen(false);
      setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", close);
    };
  }, []);

  const tabBtn = (t: TopTab<T>, on: boolean, extra = "") => (
    <button
      key={t.id}
      onClick={() => onChange(t.id)}
      className={`h-9 shrink-0 rounded-full px-4 font-sans text-[14px] transition ${on ? "bg-white text-[#131313]" : "text-[var(--text)] hover:bg-[var(--panel-2)]"} ${extra}`}
    >
      {t.label}
    </button>
  );
  const circle = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white transition hover:text-[#ffffff]";

  return (
    <>
      <header className="sticky top-0 z-30 bg-[var(--bg)]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] items-center gap-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex h-11 shrink-0 items-center rounded-full bg-white px-4" aria-label="Clarp home">
            <ClarpLogo size={26} />
          </Link>

          <nav className="hidden items-center gap-0.5 rounded-full bg-white p-1 lg:flex">
            {tabs.map((t) => tabBtn(t, value === t.id))}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => setMoreOpen((o) => !o)}
                className={`flex h-9 items-center gap-1 rounded-full px-4 font-sans text-[14px] transition ${moreActive ? "bg-white text-[#131313]" : "hover:bg-[var(--panel-2)]"}`}
              >
                {moreActive?.label ?? "More"} <ChevronDown size={15} />
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-[44px] w-52 rounded-3xl bg-white p-2 shadow-[0_24px_60px_-20px_rgba(18,18,20,.35)] ring-1 ring-[var(--line)]">
                  {more.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        onChange(m.id);
                        setMoreOpen(false);
                      }}
                      className={`block w-full rounded-2xl px-4 py-2.5 text-left font-sans text-[14.5px] hover:bg-[var(--panel-2)] ${value === m.id ? "text-[#ffffff]" : ""}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </nav>

          <button onClick={() => setSearch(true)} className="ml-auto hidden h-11 w-[210px] items-center gap-2.5 rounded-full bg-white px-4 text-left font-sans text-[14px] text-[var(--muted)] xl:flex 2xl:w-[260px]">
            <Search size={17} className="text-[var(--text)]" /> Search…
          </button>
          <button onClick={() => setSearch(true)} className={`${circle} ml-auto xl:ml-0 xl:hidden`} aria-label="Search">
            <Search size={17} />
          </button>
          {link && (
            <button
              onClick={() => {
                navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
              className={`${circle} hidden sm:flex`}
              aria-label="Copy address"
              title="Copy contract address"
            >
              {copied ? <Check size={17} className="text-[#40b66b]" /> : <Copy size={16} />}
            </button>
          )}

          <div className="relative min-w-0" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setMenuOpen((o) => !o)} className="flex h-11 min-w-0 items-center gap-2 rounded-full bg-white pl-1 pr-3">
              <TokenAvatar src={profile.src} name={profile.name} seed={profile.seed} size={36} />
              <span className="min-w-0 text-left">
                <span className="hidden max-w-[150px] truncate font-sans text-[11px] leading-tight text-[var(--muted)] sm:block">{profile.sub}</span>
                <span className="block max-w-[92px] truncate font-sans text-[14px] font-medium leading-tight sm:max-w-[150px]">{profile.name}</span>
              </span>
              <ChevronDown size={15} className="shrink-0" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-[52px] w-56 rounded-3xl bg-white p-2 shadow-[0_24px_60px_-20px_rgba(18,18,20,.35)] ring-1 ring-[var(--line)]">
                {menu.map((m) => (
                  <a key={m.label} href={m.href} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-2xl px-4 py-2.5 font-sans text-[14.5px] hover:bg-[var(--panel-2)]">
                    {m.label} <ExternalLink size={14} className="text-[var(--muted)]" />
                  </a>
                ))}
              </div>
            )}
          </div>
          <button onClick={() => setBurger(true)} className={`${circle} lg:hidden`} aria-label="Open menu">
            <Menu size={18} />
          </button>
        </div>
      </header>
      {/* phones and tablets: every section behind the menu button */}
      {burger && (
        <div className="fixed inset-0 z-40 bg-[#9b9b9b]/25 backdrop-blur-sm lg:hidden" onClick={() => setBurger(false)}>
          <div className="absolute inset-x-3 top-3 rounded-[28px] bg-white p-3 shadow-[0_24px_60px_-20px_rgba(18,18,20,.4)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-3 pb-2 pt-1">
              <span className="font-sans text-[14px] text-[var(--muted)]">Sections</span>
              <button onClick={() => setBurger(false)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--panel-2)]" aria-label="Close menu">
                <X size={17} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[...tabs, ...more].map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    onChange(t.id);
                    setBurger(false);
                  }}
                  className={`rounded-2xl px-4 py-3 text-left font-sans text-[14.5px] transition ${value === t.id ? "bg-white text-[#131313]" : "bg-[var(--panel-2)]"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <SearchModal open={search} onClose={() => setSearch(false)} />
    </>
  );
}

// ------------------------------------------------------------------ shared bits

export function ArrowBtn({ onClick, light }: { onClick?: () => void; light?: boolean }) {
  return (
    <span
      onClick={onClick}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${light ? "bg-white text-[var(--text)]" : "bg-[var(--panel-2)] group-hover:bg-[#ffffff] group-hover:text-white"}`}
    >
      <ArrowUpRight size={16} strokeWidth={1.8} />
    </span>
  );
}

export function CardHead({ title, right, onJump }: { title: ReactNode; right?: ReactNode; onJump?: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="font-sans text-[15.5px] font-medium tracking-tight">{title}</span>
      <div className="ml-auto flex items-center gap-2">
        {right}
        {onJump && (
          <button onClick={onJump} className="group" aria-label="Open">
            <ArrowBtn />
          </button>
        )}
      </div>
    </div>
  );
}

export function Pill({ on, children, onClick }: { on?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button onClick={onClick} className={`flex h-8 items-center gap-1 rounded-full px-3 font-sans text-[12.5px] transition ${on ? "bg-white text-[#131313]" : "bg-[var(--panel-2)] hover:bg-white/[0.12]"}`}>
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ big stat ("Total Balance")

export function BigStat({ title, value, note, filled, onClick }: { title: string; value: string; note?: ReactNode; filled?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`group flex min-h-[124px] w-full flex-col justify-between rounded-[24px] p-4 text-left transition sm:p-5 ${filled ? "bg-white text-[#131313]" : "panel"}`}
    >
      <div className="flex w-full items-start justify-between gap-3">
        <span className="pt-1.5 font-sans text-[15px] font-medium">{title}</span>
        <ArrowBtn light={filled} />
      </div>
      <div>
        <div className="font-sans text-[28px] font-normal leading-none tracking-[-0.035em] xl:text-[30px]">{value}</div>
        {note && <div className={`mt-1.5 font-sans text-[12px] ${filled ? "text-white/70" : "text-[var(--muted)]"}`}>{note}</div>}
      </div>
    </button>
  );
}

// ------------------------------------------------------------------ striped pill bars ("Statistic")

type Win = "all" | "24h" | "6h";
const WIN_S: Record<Win, number> = { all: Infinity, "24h": 86400, "6h": 21600 };
const WIN_L: Record<Win, string> = { all: "All time", "24h": "Last 24h", "6h": "Last 6h" };

export function TradingBars({ r, onJump }: { r: TokenReport; onJump: () => void }) {
  const all = r.traders?.chart?.candles ?? [];
  const [metric, setMetric] = useState<"vol" | "price">("vol");
  const [win, setWin] = useState<Win>("all");
  const [hover, setHover] = useState<number | null>(null);
  const N = 7;
  const buckets = useMemo(() => {
    if (all.length < 2) return [];
    const end = all[all.length - 1].t;
    let c = win === "all" ? all : all.filter((x) => x.t >= end - WIN_S[win]);
    if (c.length < 2) c = all;
    const t0 = c[0].t;
    const span = Math.max(1, end - t0);
    const out = Array.from({ length: N }, (_, i) => ({ t: t0 + (span / N) * i, v: 0, c: 0 }));
    for (const x of c) {
      const i = Math.min(N - 1, Math.floor(((x.t - t0) / span) * N));
      out[i].v += x.v;
      out[i].c = x.c;
    }
    // carry the last known price into empty buckets
    for (let i = 1; i < N; i++) if (!out[i].c) out[i].c = out[i - 1].c;
    return out.map((b) => ({ ...b, span }));
  }, [all, win]);
  const val = (b: { v: number; c: number }) => (metric === "vol" ? b.v : b.c);
  const max = Math.max(1e-18, ...buckets.map(val));
  const peak = buckets.length ? buckets.reduce((bi, b, i) => (val(b) > val(buckets[bi]) ? i : bi), 0) : 0;
  const hi = hover ?? peak;
  const label = (t: number, span: number) => {
    const d = new Date(t * 1000);
    if (span <= 2 * 86400) return d.toLocaleTimeString(undefined, { hour: "numeric" }).replace(" ", "").toLowerCase();
    if (span <= 8 * 86400) return d.toLocaleDateString(undefined, { weekday: "short" }).toLowerCase();
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const change = all.length >= 2 ? (all[all.length - 1].c / all[0].o - 1) * 100 : undefined;
  const nextWin: Win = win === "all" ? "24h" : win === "24h" ? "6h" : "all";

  return (
    <div className="panel flex flex-col p-4 sm:p-5">
      <CardHead
        title="Trading"
        right={
          <div className="hidden flex-wrap gap-1.5 sm:flex">
            <Pill on={metric === "vol"} onClick={() => setMetric("vol")}>
              Volume
            </Pill>
            <Pill on={metric === "price"} onClick={() => setMetric("price")}>
              Price
            </Pill>
            <Pill onClick={() => setWin(nextWin)}>
              {WIN_L[win]} <ChevronDown size={14} />
            </Pill>
          </div>
        }
      />
      <div className="mt-3 flex gap-1.5 sm:hidden">
        <Pill on={metric === "vol"} onClick={() => setMetric("vol")}>
          Volume
        </Pill>
        <Pill on={metric === "price"} onClick={() => setMetric("price")}>
          Price
        </Pill>
        <Pill onClick={() => setWin(nextWin)}>
          {WIN_L[win]} <ChevronDown size={14} />
        </Pill>
      </div>
      {buckets.length ? (
        <div className="mt-3 grid flex-1 grid-cols-1 gap-4 sm:grid-cols-[120px_1fr]">
          <div className="order-2 flex flex-col justify-end sm:order-1">
            {change !== undefined && (
              <>
                <span className={`w-fit rounded-full px-2.5 py-0.5 font-sans text-[12.5px] text-white ${change >= 0 ? "bg-[#40b66b]" : "bg-[#ff5f52]"}`}>since launch</span>
                <div className="mt-2 font-sans text-[30px] font-normal leading-none tracking-[-0.04em]">
                  {change >= 0 ? "+" : ""}
                  {Math.abs(change) >= 1000 ? `${(change / 1000).toFixed(1)}K` : change.toFixed(0)}%
                </div>
              </>
            )}
            <div className="mt-1.5 font-sans text-[12px] leading-snug text-[var(--muted)]">
              {r.traders ? `${r.traders.swaps.toLocaleString()} swaps by ${r.traders.wallets} traders` : "price change"}
            </div>
            <button onClick={onJump} className="mt-1.5 w-fit font-sans text-[12px] text-[#ffffff] hover:underline">
              See every trader
            </button>
          </div>
          <div className="order-1 flex h-[210px] items-end justify-between gap-2 pt-10 sm:order-2 sm:h-[220px] sm:gap-2.5" onMouseLeave={() => setHover(null)}>
            {buckets.map((b, i) => {
              const on = i === hi;
              const hpct = Math.max(30, (val(b) / max) * 100);
              return (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-2" onMouseEnter={() => setHover(i)}>
                  <div className="relative flex w-full max-w-[40px] flex-1 items-end">
                    <div className={`relative w-full rounded-full ${on ? "stripes-on" : "stripes"}`} style={{ height: `${hpct}%` }}>
                      {on && (
                        <span className="absolute -top-9 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-white text-[#131313] px-2 py-0.5 font-sans text-[11.5px] text-white">
                          <ArrowUp size={12} />
                          {metric === "vol" ? money(b.v) : usd(b.c)}
                          <span className="absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-[#ffffff]" />
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-sans text-[11.5px] text-[var(--muted)]">{label(b.t, b.span)}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex h-[180px] items-center justify-center rounded-3xl bg-[var(--panel-2)] font-sans text-[13px] text-[var(--muted)]">No trading history yet</div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ progress rows ("Savings")

export function HoldersCard({ r, onJump }: { r: TokenReport; onJump: () => void }) {
  const h = r.holders;
  const rows = h
    ? [
        { k: "Top 10 wallets", v: h.top10ExInfra },
        { k: "Linked wallets", v: h.linkedPercent },
        { k: "Snipers", v: h.sniperHeldPercent ?? 0 },
        { k: "Bundled at launch", v: h.bundle?.heldPercent ?? 0 },
        { k: "Dev", v: h.devPercent },
      ]
    : [];
  const scale = Math.max(25, ...rows.map((x) => x.v));
  const loud = rows.slice(1).reduce((bi, x, i) => (x.v > rows[bi].v ? i + 1 : bi), 1);
  return (
    <div className="panel p-4 sm:p-5">
      <CardHead title="Holders" onJump={onJump} />
      {h ? (
        <>
          <div className="mt-2 font-sans text-[30px] font-normal leading-none tracking-[-0.04em]">{(h.holderCount ?? 0).toLocaleString()}</div>
          <div className="mt-1.5 font-sans text-[12.5px] text-[var(--muted)]">
            <span className={h.top10ExInfra >= 40 ? "text-[#ff5f52]" : "text-[#40b66b]"}>{h.top10ExInfra.toFixed(1)}%</span> held by the top 10 wallets.
          </div>
          <div className="mt-4 space-y-3">
            {rows.map((x, i) => (
              <div key={x.k}>
                <div className="mb-1.5 flex justify-between font-sans text-[13px]">
                  <span>{x.k}</span>
                  <span className={x.v >= 10 && i > 0 ? "text-[#ff5f52]" : ""}>{x.v.toFixed(1)}% of supply</span>
                </div>
                <div className="relative h-2 rounded-full bg-[var(--panel-2)]">
                  <div className={`h-full rounded-full ${i === loud && x.v > 0 ? "stripes-on" : "bg-[#ffffff]"}`} style={{ width: `${Math.max(x.v > 0 ? 3 : 0, (x.v / scale) * 100)}%` }} />
                  {i === loud && x.v > 0 && (
                    <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#ffffff] shadow" style={{ left: `${Math.max(3, (x.v / scale) * 100)}%` }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-5 font-sans text-[14px] text-[var(--muted)]">Holder data didn&apos;t load.</div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ gauge ("Monthly Target")

function arc(cx: number, cy: number, rad: number, a0: number, a1: number) {
  const p = (a: number) => [cx + rad * Math.cos((a * Math.PI) / 180), cy + rad * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${rad} ${rad} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

const VERDICT: Record<string, { text: string; tone: string }> = {
  "LOOKS LEGIT": { text: "Looks legit", tone: "bg-[#e3f7ea] text-[#40b66b]" },
  MIXED: { text: "Mixed signals", tone: "bg-[#fdf6dc] text-[#a07c00]" },
  SKETCHY: { text: "Sketchy", tone: "bg-[#fdecec] text-[#ff5f52]" },
  "LIKELY RUG": { text: "Likely a rug", tone: "bg-[#fdecec] text-[#ff5f52]" },
};

export function ScoreGauge({
  score,
  verdict,
  summary,
  parts,
  title = "Clarp score",
  onJump,
}: {
  score: number;
  verdict: string;
  summary?: string;
  parts: { k: string; v?: number; onClick?: () => void }[];
  title?: string;
  onJump?: () => void;
}) {
  const A0 = 150;
  const A1 = 390;
  const end = A0 + ((A1 - A0) * Math.max(2, Math.min(100, score))) / 100;
  const vd = VERDICT[verdict] ?? { text: verdict, tone: "bg-[var(--panel-2)]" };
  return (
    <div className="panel p-5 sm:p-6">
      <CardHead title={title} onJump={onJump} />
      <div className="relative mx-auto mt-1 w-full max-w-[250px]">
        <svg viewBox="0 0 300 230" className="w-full">
          <path d={arc(150, 150, 118, A0, A1)} fill="none" stroke="#262626" strokeWidth="30" strokeLinecap="round" />
          <path d={arc(150, 150, 118, A0, end)} fill="none" stroke={P} strokeWidth="30" strokeLinecap="round" />
        </svg>
        <div className="absolute inset-x-0 top-[34%] flex flex-col items-center">
          <span className="font-sans text-[40px] font-normal leading-none tracking-[-0.05em]">
            {score}
            <span className="text-[16px] text-[var(--muted)]">/100</span>
          </span>
          <span className={`mt-2 rounded-full px-2.5 py-0.5 font-sans text-[12px] font-medium ${vd.tone}`}>{vd.text}</span>
        </div>
      </div>
      {summary && <p className="mx-auto mt-1 max-w-[280px] text-center font-sans text-[12.5px] leading-snug text-[var(--muted)]">{summary}</p>}
      <div className="mt-4 grid grid-cols-3 border-t line pt-3">
        {parts.map((p) => {
          const good = (p.v ?? 0) >= 50;
          return (
            <button key={p.k} onClick={p.onClick} className="flex flex-col items-center gap-1 rounded-2xl py-1 transition hover:bg-[var(--panel-2)]">
              <span className="font-sans text-[12px] text-[var(--muted)]">{p.k}</span>
              <span className="flex items-center gap-1 font-sans text-[17px]">
                {p.v === undefined ? null : good ? <ArrowUp size={14} className="text-[#40b66b]" /> : <ArrowDown size={14} className="text-[#ff5f52]" />}
                {p.v ?? "—"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ small rings ("Income Breakdown")

export function RingsCard({
  title,
  parts,
  empty,
  onJump,
  money: isMoney = true,
}: {
  title: string;
  parts: { k: string; v: number; c: string }[];
  empty: string;
  onJump?: () => void;
  money?: boolean;
}) {
  const total = parts.reduce((a, b) => a + b.v, 0);
  return (
    <div className="panel p-5 sm:p-6">
      <CardHead title={title} onJump={onJump} />
      {total > 0 ? (
        <>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {parts.map((p) => {
              const f = p.v / total;
              const R = 30;
              const L = 2 * Math.PI * R;
              return (
                <div key={p.k} className="flex flex-col items-center gap-2">
                  <svg viewBox="0 0 80 80" className="w-[54px] -rotate-90 sm:w-[58px]">
                    <circle cx="40" cy="40" r={R} fill="none" stroke="#262626" strokeWidth="9" />
                    {f > 0 && <circle cx="40" cy="40" r={R} fill="none" stroke={p.c} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${Math.max(2, f * L)} ${L}`} />}
                  </svg>
                  <span className="text-center font-sans text-[11.5px] leading-tight text-[var(--muted)]">{p.k}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-3">
            {parts.map((p) => (
              <div key={p.k} className="flex items-center gap-2 border-b line py-2.5 font-sans text-[13px] last:border-0">
                <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.c }} />
                <span className="font-medium">{Math.round((p.v / total) * 100)}%</span>
                <span className="text-[var(--muted)]">{p.k}</span>
                <span className="ml-auto">{isMoney ? money(p.v) : p.v.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-5 flex h-[180px] items-center justify-center rounded-3xl bg-[var(--panel-2)] px-6 text-center font-sans text-[14px] text-[var(--muted)]">{empty}</div>
      )}
    </div>
  );
}

export function profitParts(r: TokenReport) {
  const t = r.traders;
  if (!t) return [];
  const dev = t.top.filter((w) => w.role === "dev").reduce((a, w) => a + Math.max(0, w.pnlUsd), 0);
  const insiders = Math.max(0, t.insiderProfit - dev);
  const snipers = Math.max(0, t.sniperProfit);
  const rest = Math.max(0, t.totalProfit - dev - insiders - snipers);
  return [
    { k: "Dev", v: dev, c: P },
    { k: "Insiders", v: insiders, c: "#ff5f52" },
    { k: "Snipers", v: snipers, c: "#5fd3dd" },
    { k: "Everyone else", v: rest, c: "#40b66b" },
  ];
}

// ------------------------------------------------------------------ trader cards ("Top Product")

function WalletArt({ seed }: { seed: string }) {
  const h = hash(seed);
  const hue = h % 360;
  const x = 30 + (h % 40);
  const y = 30 + ((h >> 6) % 40);
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id={`wa${h}`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor={`hsl(${hue} 90% 80%)`} />
          <stop offset="1" stopColor={`hsl(${(hue + 40) % 360} 75% 55%)`} />
        </radialGradient>
      </defs>
      <circle cx={x} cy={y} r="30" fill={`url(#wa${h})`} />
      <circle cx={100 - x / 2} cy={100 - y / 3} r="14" fill={`hsl(${(hue + 180) % 360} 80% 70%)`} opacity=".8" />
      <circle cx={x / 1.6} cy={95 - y / 4} r="7" fill="#9b9b9b" opacity=".85" />
    </svg>
  );
}

export function TraderCards({ r, onJump }: { r: TokenReport; onJump: () => void }) {
  const [side, setSide] = useState<"win" | "lose">("win");
  const t = r.traders;
  const scroller = useRef<HTMLDivElement>(null);
  if (!t) return null;
  const sources = new Set(t.distributors.map((d) => d.address));
  const list: TraderPnl[] = side === "win" ? t.top.slice(0, 8) : t.biggestLosers.slice(0, 8);
  const tag = (w: TraderPnl) =>
    w.role === "dev" ? "dev" : sources.has(w.address) ? "splitter" : w.role === "split" ? "split" : w.role === "sniper" ? "sniper" : w.links.length ? "linked" : undefined;
  return (
    <div className="panel p-4 sm:p-5">
      <CardHead
        title={side === "win" ? "Top traders" : "Biggest losers"}
        right={
          <Pill onClick={() => setSide(side === "win" ? "lose" : "win")}>
            {side === "win" ? "Winners" : "Losers"} <ChevronDown size={14} />
          </Pill>
        }
        onJump={onJump}
      />
      <div ref={scroller} className="no-scrollbar -mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        {list.map((w) => {
          const tg = tag(w);
          return (
            <Link key={w.address} href={`/address/${r.token.chain}/${w.address}`} className="group w-[44%] shrink-0 snap-start sm:w-[calc(20%-10px)] sm:min-w-[150px]">
              <div className="relative aspect-[1.3] overflow-hidden rounded-[18px] bg-[var(--panel-2)] transition group-hover:ring-2 group-hover:ring-[#ffffff]/40">
                <WalletArt seed={w.address} />
                {w.roi !== undefined && w.buyUsd >= 20 && (
                  <span className="absolute right-2.5 top-2.5 rounded-full bg-[#f6e43a] px-2 py-0.5 font-sans text-[11.5px] font-medium text-[#9b9b9b]">
                    {w.roi >= 0 ? "+" : ""}
                    {Math.round(w.roi * 100)}%
                  </span>
                )}
                {tg && <span className="absolute left-2.5 top-2.5 rounded-full bg-[#ff5f52] px-2 py-0.5 font-sans text-[11.5px] font-medium text-white">{tg}</span>}
              </div>
              <div className="mt-2 truncate font-sans text-[13px]">
                {w.address.slice(0, 6)}…{w.address.slice(-4)}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2 font-sans">
                <span className={`text-[15px] font-medium ${w.pnlUsd >= 0 ? "" : "text-[#ff5f52]"}`}>{money(w.pnlUsd)}</span>
                <span className="text-[12px] text-[var(--muted)]">in {money(w.buyUsd)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1">
                {Array.from({ length: Math.min(3, w.buys) }).map((_, i) => (
                  <span key={`b${i}`} className="h-2 w-2 rounded-full bg-[#40b66b]" />
                ))}
                {Array.from({ length: Math.min(3, w.sells) }).map((_, i) => (
                  <span key={`s${i}`} className="h-2 w-2 rounded-full bg-[#9b9b9b]" />
                ))}
                <span className="ml-1 font-sans text-[11.5px] text-[var(--muted)]">
                  {w.buys} buys · {w.sells} sells
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
