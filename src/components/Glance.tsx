"use client";
// Overview panels for the token page, explorer style: red-flag alert, grouped risk signals, distribution charts.
import { AlertTriangle, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Box, KV } from "@/components/ui";
import type { TokenReport } from "@/lib/types";

export type Jump = "findings" | "holders" | "map" | "trading" | "dev" | "trace" | "tech" | "launch";
type Tone = "bad" | "warn" | "good" | undefined;

const pct = (n?: number, d = 1) => (n === undefined ? "—" : `${n.toFixed(n < 10 ? d : 0)}%`);
const money = (n?: number) => {
  if (n === undefined) return "—";
  const a = Math.abs(n);
  return `${n < 0 ? "-" : ""}$${a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1000 ? `${(a / 1000).toFixed(a >= 10_000 ? 0 : 1)}K` : Math.round(a)}`;
};
const num = (n?: number) => (n === undefined ? "—" : n.toLocaleString());

interface Signal {
  k: string;
  v: string;
  sub?: string;
  tone?: Tone;
  jump: Jump;
}

function groups(r: TokenReport): { title: string; rows: Signal[] }[] {
  const h = r.holders;
  const t = r.traders;
  const f = r.flow;
  const l = r.launches;
  const p = r.token.creator?.profile;
  const tr = r.trace;
  const h24 = f?.windows.find((w) => w.key === "h24");
  const mixer = tr?.mixer?.[0];
  const tech = r.tech?.checks?.length ? r.tech : undefined;
  const fails = tech?.checks?.filter((c) => c.status === "fail").length ?? 0;
  const keep = (xs: (Signal | false | undefined)[]) => xs.filter(Boolean) as Signal[];
  return [
    {
      title: "Holders",
      rows: keep([
        { k: "Top 10 hold", v: pct(h?.top10ExInfra), sub: h ? `${num(h.holderCount)} holders` : undefined, tone: h && h.top10ExInfra > 35 ? "bad" : h && h.top10ExInfra > 20 ? "warn" : undefined, jump: "holders" },
        { k: "Dev holds", v: pct(h?.devPercent), sub: r.dev?.soldPercent !== undefined ? `sent out ${Math.round(r.dev.soldPercent)}%` : undefined, tone: (h?.devPercent ?? 0) > 10 ? "bad" : (h?.devPercent ?? 0) > 5 ? "warn" : undefined, jump: "holders" },
        { k: "Linked groups", v: h ? `${h.clusters.length}` : "—", sub: h ? `hold ${pct(h.linkedPercent)}` : undefined, tone: (h?.linkedPercent ?? 0) > 10 ? "bad" : (h?.linkedPercent ?? 0) > 5 ? "warn" : undefined, jump: "map" },
        { k: "Bundled launch", v: h?.bundle ? `${h.bundle.wallets} wallets` : "None", sub: h?.bundle ? `hold ${pct(h.bundle.heldPercent)}` : undefined, tone: (h?.bundle?.heldPercent ?? 0) >= 10 ? "bad" : h?.bundle && h.bundle.heldPercent >= 3 ? "warn" : undefined, jump: "holders" },
        { k: "Snipers", v: h?.earlyBuyers.length ? `${h.earlyBuyers.length}` : "None", sub: h?.sniperSoldShare !== undefined ? `sold ${Math.round(h.sniperSoldShare)}%` : undefined, tone: (h?.sniperHeldPercent ?? 0) > 15 ? "bad" : (h?.sniperHeldPercent ?? 0) > 5 ? "warn" : undefined, jump: "holders" },
        { k: "Fresh wallets", v: h?.fresh ? `${h.fresh.count} of ${h.fresh.sampled}` : "—", sub: h?.fresh?.count ? `hold ${pct(h.fresh.percent)}` : undefined, tone: (h?.fresh?.percent ?? 0) >= 20 ? "bad" : (h?.fresh?.percent ?? 0) >= 8 ? "warn" : undefined, jump: "holders" },
      ]),
    },
    {
      title: "Trading",
      rows: keep([
        t && { k: "Traders", v: num(t.wallets), sub: `${t.profitable} up · ${t.losing} down`, jump: "trading" },
        t && { k: "Dev side PnL", v: money(t.insiderProfit), tone: t.insiderProfit >= 1000 ? "bad" : t.insiderProfit >= 200 ? "warn" : undefined, jump: "trading" },
        t && { k: "Winners tied in", v: `${t.linkedWinners} of ${t.top.length}`, tone: t.linkedWinners >= 3 ? "bad" : t.linkedWinners ? "warn" : undefined, jump: "trading" },
        t && {
          k: "Split dumps",
          v: t.distributors.length ? `${t.distributors.reduce((a, d) => a + d.recipients, 0)} wallets` : "None",
          sub: t.distributors.length ? `sold ${money(t.distributors.reduce((a, d) => a + d.soldUsd, 0))}` : undefined,
          tone: t.distributors.length ? "bad" : undefined,
          jump: "trading",
        },
        f && { k: "Round-trip volume", v: pct(f.roundTripShare, 0), tone: f.roundTripShare >= 50 ? "bad" : f.roundTripShare >= 30 ? "warn" : undefined, jump: "trading" },
        h24 && { k: "Buyers / sellers 24h", v: `${h24.buyers} / ${h24.sellers}`, tone: h24.sellers >= 2 * Math.max(1, h24.buyers) && h24.sellers >= 10 ? "warn" : undefined, jump: "trading" },
      ]),
    },
    {
      title: "Dev & project",
      rows: keep([
        l && { k: "Past launches", v: num(l.total), sub: `${l.rugged} rugged · ${l.dead} dead`, tone: l.rugged >= 2 ? "bad" : l.rugged || l.dead >= 3 ? "warn" : undefined, jump: "dev" },
        p && { k: "Creator followers", v: num(p.followers), sub: p.spamLabel === 0 ? "likely spammy" : p.x ? `X @${p.x}` : undefined, tone: p.spamLabel === 0 || p.followers < 50 ? "bad" : undefined, jump: "dev" },
        !p && { k: "Creator", v: r.token.creator?.username ? `@${r.token.creator.username}` : "Anonymous", tone: r.token.creator ? undefined : "warn", jump: "dev" },
        tr && {
          k: "Funding trail",
          v: mixer?.level === "high" ? "Mixer" : tr.ruggerHop !== undefined ? `Rugger ${tr.ruggerHop} hop${tr.ruggerHop === 1 ? "" : "s"} back` : mixer ? "Maybe mixed" : "Clean",
          sub: `${Math.max(0, tr.nodes.length - 1)} hops`,
          tone: mixer?.level === "high" || tr.ruggerHop !== undefined ? "bad" : mixer ? "warn" : undefined,
          jump: "trace",
        },
        { k: "Tech", v: tech?.verdict ?? (r.scores.tech === null ? "Nothing to check" : `${r.scores.tech}/100`), sub: tech?.checks ? `${fails} failed checks` : undefined, tone: fails >= 3 ? "bad" : fails ? "warn" : undefined, jump: "tech" },
        r.security && { k: "Honeypot", v: r.security.honeypot ? "Yes" : "No", sub: "GoPlus", tone: r.security.honeypot ? "bad" : undefined, jump: "findings" },
      ]),
    },
  ];
}

export function RedFlags({ r, onJump }: { r: TokenReport; onJump: (j: Jump) => void }) {
  const [all, setAll] = useState(false);
  const reds = r.findings.filter((f) => f.severity === "red");
  if (!reds.length) return null;
  const shown = all ? reds : reds.slice(0, 4);
  return (
    <div className="panel overflow-hidden !border-[#ff5f52]/30 bg-[#ff5f52]/[0.04]">
      <div className="flex items-center justify-between gap-3 border-b border-[#ff5f52]/20 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2 font-sans text-[13.5px] font-semibold">
          <AlertTriangle size={15} className="text-[#ff5f52]" />
          {reds.length} red flag{reds.length > 1 ? "s" : ""}
        </div>
        <button onClick={() => onJump("findings")} className="inline-flex items-center gap-0.5 font-sans text-[12.5px] text-[var(--muted)] hover:text-[var(--text)]">
          All findings <ChevronRight size={13} />
        </button>
      </div>
      <ul className="grid divide-y divide-[#ff5f52]/10 md:grid-cols-2 md:divide-y-0">
        {shown.map((f, i) => (
          <li key={i} className="flex gap-2.5 px-4 py-2.5 font-sans text-[13.5px] leading-snug sm:px-5 md:border-b md:border-[#ff5f52]/10">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff5f52]" />
            {f.text}
          </li>
        ))}
      </ul>
      {reds.length > 4 && (
        <button onClick={() => setAll(!all)} className="w-full px-4 py-2.5 text-left font-sans text-[12.5px] text-[var(--muted)] hover:text-[var(--text)] sm:px-5">
          {all ? "Show less" : `Show ${reds.length - 4} more`}
        </button>
      )}
    </div>
  );
}

export function RiskSignals({ r, onJump }: { r: TokenReport; onJump: (j: Jump) => void }) {
  const gs = groups(r);
  return (
    <Box title="Risk signals" right="click a row for details">
      <div className="grid md:grid-cols-3 md:divide-x md:divide-[var(--line)]">
        {gs.map((g) => (
          <div key={g.title} className="border-b line last:border-0 md:border-0">
            <div className="px-5 pb-1 pt-3 font-sans text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ffffff]">{g.title}</div>
            {g.rows.map((x) => (
              <button key={x.k} onClick={() => onJump(x.jump)} className="block w-full text-left transition hover:bg-white/[0.09]">
                <KV k={x.k} hint={x.sub} tone={x.tone}>
                  {x.v}
                </KV>
              </button>
            ))}
          </div>
        ))}
      </div>
    </Box>
  );
}

export function Distribution({ r, onJump }: { r: TokenReport; onJump: (j: Jump) => void }) {
  const h = r.holders;
  const t = r.traders;
  const parts = h
    ? [
        { k: "Dev", v: Math.max(0, h.devPercent), c: "#ff5f52" },
        { k: "Linked groups", v: Math.max(0, h.linkedPercent), c: "#ff5f52" },
        { k: "Other top 10", v: Math.max(0, h.top10ExInfra - Math.min(h.top10ExInfra, h.linkedPercent)), c: "#ffffff" },
        { k: "Pool / burn / lockers", v: Math.max(0, Math.min(100, h.top10Percent - h.top10ExInfra)), c: "#9b9b9b" },
      ].filter((p) => p.v > 0.05)
    : [];
  if (h) parts.push({ k: "Everyone else", v: Math.max(0, 100 - parts.reduce((a, p) => a + p.v, 0)), c: "#2a2a2a" });
  const sources = new Set((t?.distributors ?? []).map((d) => d.address));
  const rows = t ? [...t.top.slice(0, 6), ...t.biggestLosers.slice(0, 3)].sort((a, b) => b.pnlUsd - a.pnlUsd) : [];
  const max = Math.max(1, ...rows.map((w) => Math.abs(w.pnlUsd)));
  return (
    <Box title="Distribution" right={h?.source}>
      {h && (
        <div className="border-b line px-4 py-4 sm:px-5">
          <div className="mb-2 font-sans text-[12.5px] text-[var(--muted)]">Supply</div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-[var(--panel-2)]">
            {parts.map((p) => (
              <div key={p.k} style={{ width: `${p.v}%`, background: p.c }} title={`${p.k}: ${p.v.toFixed(1)}%`} />
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 font-sans text-[12.5px]">
            {parts.map((p) => (
              <span key={p.k} className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                  <span className="h-2 w-2 rounded-sm" style={{ background: p.c }} />
                  {p.k}
                </span>
                <b className="font-medium">{p.v.toFixed(1)}%</b>
              </span>
            ))}
          </div>
        </div>
      )}
      {rows.length > 0 && t && (
        <button onClick={() => onJump("trading")} className="block w-full px-4 py-4 text-left transition hover:bg-white/[0.09] sm:px-5">
          <div className="mb-2 flex justify-between font-sans text-[12.5px] text-[var(--muted)]">
            <span>Trader PnL</span>
            <span>
              {money(t.totalProfit)} won · {money(t.totalLoss)} lost
            </span>
          </div>
          <div className="space-y-1">
            {rows.map((w) => {
              const tied = sources.has(w.address) || w.role === "dev" || w.role === "split" || w.links.some((x) => /dev|holder|top trader|same token source/.test(x));
              const width = (Math.abs(w.pnlUsd) / max) * 50;
              return (
                <div key={w.address} className="grid grid-cols-[84px_1fr_58px] items-center gap-2 font-sans text-[12px]">
                  <span className="mono truncate text-[var(--muted)]">
                    {w.address.slice(0, 6)}…{w.address.slice(-3)}
                  </span>
                  <div className="relative h-2.5">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--panel-2)]" />
                    <div
                      className="absolute inset-y-0 rounded-[2px]"
                      style={{ left: w.pnlUsd >= 0 ? "50%" : `${50 - width}%`, width: `${Math.max(0.6, width)}%`, background: tied ? "#ff5f52" : w.pnlUsd >= 0 ? "#ffffff" : "#9b9b9b" }}
                    />
                  </div>
                  <span className={`text-right font-medium ${tied ? "text-[#ff5f52]" : ""}`}>{money(w.pnlUsd)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-2.5 font-sans text-[11.5px] text-[var(--muted)]">
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#ff5f52]" /> tied to insiders or a split source
          </div>
        </button>
      )}
    </Box>
  );
}
