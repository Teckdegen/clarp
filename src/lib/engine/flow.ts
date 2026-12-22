// Trading flow: who is actually trading this token, and is the volume real?
// Built from GeckoTerminal's pool windows and its last ~300 trades (each with the wallet that made it),
// cross-checked against what the scan already knows: dev wallets, linked clusters, snipers, funder-linked wallets.
import { ledger } from "./ledger";
import type { Chain } from "../chains";
import { geckoPool, geckoTrades, type GeckoTrade } from "../sources/market";
import type { Finding, FunderNetwork, HolderAnalysis, TradeFlow, TradeInsider } from "../types";

export interface FlowCtx {
  devWallets: string[];
  holders?: HolderAnalysis;
  network?: FunderNetwork[];
}

export async function gatherFlow(chain: Chain, pool: string | undefined, ctx: FlowCtx): Promise<TradeFlow | undefined> {
  if (!pool) return undefined;
  const [p, trades] = await Promise.all([geckoPool(chain, pool), geckoTrades(chain, pool)]);
  if (!p && !trades.length) return undefined;
  return analyzeFlow(p?.windows ?? {}, trades, ctx);
}

/** Pure: everything below is testable without the network. */
export function analyzeFlow(windows: Record<string, { buys: number; sells: number; buyers: number; sellers: number; traders?: number; volumeUsd?: number }>, trades: GeckoTrade[], ctx: FlowCtx): TradeFlow {
  const dev = new Set(ctx.devWallets.map((w) => w.toLowerCase()));
  const holderPct = new Map((ctx.holders?.holders ?? []).map((h) => [h.address, h.percent]));
  const cluster = new Map<string, number>();
  for (const c of ctx.holders?.clusters ?? []) for (const m of c.members) cluster.set(m, c.id);
  const snipers = new Set(ctx.holders?.earlyBuyers ?? []);
  const funderLinked = new Set((ctx.network ?? []).filter((n) => !n.kind || n.kind === "eoa" || n.kind === "unknown").flatMap((n) => n.wallets.filter((w) => !w.isDev).map((w) => w.address)));

  // per wallet
  const by = new Map<string, { buys: number; sells: number; buyUsd: number; sellUsd: number }>();
  for (const t of trades) {
    const w = by.get(t.wallet) ?? { buys: 0, sells: 0, buyUsd: 0, sellUsd: 0 };
    if (t.kind === "buy") (w.buys++, (w.buyUsd += t.usd));
    else (w.sells++, (w.sellUsd += t.usd));
    by.set(t.wallet, w);
  }
  const volume = trades.reduce((a, t) => a + t.usd, 0);
  const buyUsd = trades.filter((t) => t.kind === "buy").reduce((a, t) => a + t.usd, 0);

  // round trips: wallets that bought AND sold roughly the same dollars inside the sample
  let rtVolume = 0;
  let roundTrippers = 0;
  for (const w of by.values()) {
    if (w.buys >= 2 && w.sells >= 2) {
      const lo = Math.min(w.buyUsd, w.sellUsd);
      const hi = Math.max(w.buyUsd, w.sellUsd);
      if (hi > 0 && lo / hi >= 0.6) {
        roundTrippers++;
        rtVolume += w.buyUsd + w.sellUsd;
      }
    }
  }
  const ranked = [...by.entries()].sort((a, b) => b[1].buyUsd + b[1].sellUsd - (a[1].buyUsd + a[1].sellUsd));
  const top3 = ranked.slice(0, 3).reduce((a, [, w]) => a + w.buyUsd + w.sellUsd, 0);

  // trade sizes: bots tend to trade the same amount again and again
  const sizes = trades.map((t) => t.usd).filter((x) => x > 0);
  const mean = sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 0;
  const cv = sizes.length >= 15 && mean > 0 ? Math.sqrt(sizes.reduce((a, b) => a + (b - mean) ** 2, 0) / sizes.length) / mean : undefined;

  // insiders in the tape
  const roleOf = (w: string): TradeInsider["role"] | undefined =>
    dev.has(w) ? "dev" : cluster.has(w) ? "cluster" : snipers.has(w) ? "sniper" : funderLinked.has(w) ? "funder-linked" : undefined;
  const insiders: TradeInsider[] = [];
  for (const [wallet, w] of by) {
    const role = roleOf(wallet);
    if (role) insiders.push({ wallet, role, cluster: cluster.get(wallet), trades: w.buys + w.sells, buyUsd: w.buyUsd, sellUsd: w.sellUsd });
  }
  insiders.sort((a, b) => b.sellUsd - a.sellUsd);

  const ts = trades.map((t) => t.at).sort();
  const win = (k: string) => {
    const v = windows[k];
    return v ? { key: k, ...v } : undefined;
  };
  return {
    windows: ["m5", "h1", "h6", "h24"].map(win).filter(Boolean) as TradeFlow["windows"],
    sampled: trades.length,
    since: ts[0],
    volumeUsd: volume,
    buyUsd,
    sellUsd: volume - buyUsd,
    traders: by.size,
    roundTrippers,
    roundTripShare: volume ? (rtVolume / volume) * 100 : 0,
    heavyTraders: [...by.values()].filter((w) => w.buys + w.sells >= 5).length,
    top3Share: volume ? (top3 / volume) * 100 : 0,
    sizeSpread: cv,
    insiders,
    insiderSellUsd: insiders.reduce((a, i) => a + i.sellUsd, 0),
    insiderBuyUsd: insiders.reduce((a, i) => a + i.buyUsd, 0),
    topTraders: ranked.slice(0, 12).map(([wallet, w]) => ({ wallet, ...w, holdsPercent: holderPct.get(wallet), role: roleOf(wallet) })),
  };
}

const usd = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : `$${Math.round(n)}`);

/** Findings + score deltas: wash trading hits the holder/market score, insider selling hits the dev score. */
export function scoreFlow(f: TradeFlow | undefined, holderCount?: number, reportedVolume?: number): { holderDelta: number; devDelta: number; findings: Finding[] } {
  let holderDelta = 0;
  let devDelta = 0;
  const out = ledger(() => holderDelta + devDelta);
  if (!f || !f.sampled) return { holderDelta, devDelta, findings: out };
  const enough = f.sampled >= 12 && f.volumeUsd >= 300;

  // wash trading
  const washSignals: string[] = [];
  if (enough && f.roundTripShare >= 50 && f.roundTrippers >= 3) washSignals.push(`${Math.round(f.roundTripShare)}% of recent volume is wallets buying and selling the same money back and forth`);
  if (enough && f.top3Share >= 70 && f.traders >= 4) washSignals.push(`3 wallets make ${Math.round(f.top3Share)}% of the volume`);
  if (enough && f.sizeSpread !== undefined && f.sizeSpread < 0.15) washSignals.push("trades are nearly all the same size (bot pattern)");
  const h24 = f.windows.find((w) => w.key === "h24");
  if (h24 && holderCount !== undefined && (h24.traders ?? h24.buyers) >= 15 && holderCount <= Math.max(3, (h24.traders ?? h24.buyers) / 10))
    washSignals.push(`${h24.traders ?? h24.buyers} wallets traded it today but only ${holderCount} hold it`);
  if (washSignals.length >= 2) {
    holderDelta -= 20;
    out.push({ severity: "red", area: "market", text: `Volume looks fake: ${washSignals.slice(0, 2).join("; ")}` });
  } else if (washSignals.length === 1) {
    holderDelta -= 8;
    out.push({ severity: "yellow", area: "market", text: `Possible wash trading: ${washSignals[0]}` });
  }

  // headline volume vs what actually traded in the pool
  if (h24?.volumeUsd !== undefined && reportedVolume && reportedVolume >= 5000 && reportedVolume > 20 * Math.max(1, h24.volumeUsd)) {
    holderDelta -= 5;
    out.push({ severity: "yellow", area: "market", text: `Listed 24h volume is ${usd(reportedVolume)} but the pool's actual trades add up to ${usd(h24.volumeUsd)}: the headline number is inflated` });
  }

  // demand
  if (h24 && h24.buys + h24.sells >= 20) {
    const ratio = h24.sells / Math.max(1, h24.buys);
    if (h24.sellers >= 2 * Math.max(1, h24.buyers) && h24.sellers >= 10) out.push({ severity: "yellow", area: "market", text: `Sellers outnumber buyers ${h24.sellers} to ${h24.buyers} in the last 24h` });
    else if (ratio < 0.5 && h24.buyers >= 10) out.push({ severity: "green", area: "market", text: `${h24.buyers} buyers vs ${h24.sellers} sellers in the last 24h` });
  }

  // insiders
  const sells = f.insiders.filter((i) => i.sellUsd > 0);
  const bySell = (r: TradeInsider["role"]) => sells.filter((i) => i.role === r).reduce((a, i) => a + i.sellUsd, 0);
  const devSold = bySell("dev");
  const linkedSold = bySell("cluster") + bySell("funder-linked");
  const sniperSold = bySell("sniper");
  if (devSold >= 50) {
    devDelta -= devSold >= 1000 ? 20 : 10;
    out.push({ severity: "red", area: "dev", text: `Dev wallets sold ${usd(devSold)} in recent trades` });
  }
  if (linkedSold >= 100) {
    devDelta -= linkedSold >= 1000 ? 12 : 6;
    out.push({ severity: linkedSold >= 1000 ? "red" : "yellow", area: "dev", text: `Wallets linked to the dev or each other sold ${usd(linkedSold)} in recent trades` });
  }
  if (sniperSold >= 200) out.push({ severity: "yellow", area: "holders", text: `Launch snipers sold ${usd(sniperSold)} in recent trades` });
  return { holderDelta, devDelta, findings: out };
}
