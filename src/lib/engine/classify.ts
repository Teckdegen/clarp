// Pure rules for deciding whether a past launch rugged. Tuned for memecoin launchpads; edit freely.
import type { LaunchStatus } from "../types";

export interface LaunchMetrics {
  deployedAt?: string;
  marketCap?: number;
  liquidityUsd?: number;
  holders?: number;
  volume24h?: number;
  athMarketCap?: number;
  /** Last trade, where the source tells us. */
  lastTradeAt?: string;
  /** Whether any market data source knew the token at all. */
  hasMarket: boolean;
}

export const RUG_RULES = {
  tooNewHours: 24,
  /** Down this much from all-time-high... */
  rugDrawdown: 0.9,
  /** ...and the market cap is now below this (USD). */
  rugMaxMcap: 25_000,
  deadLiquidity: 1_000,
  deadMcap: 3_000,
  /** Abandoned: older than this, almost no holders and no volume. */
  abandonedDays: 3,
  abandonedHolders: 15,
  /** Nobody has traded it for this long. */
  silentDays: 14,
};

export function classifyLaunch(m: LaunchMetrics, now = Date.now()): { status: LaunchStatus; reason: string; drawdown?: number } {
  const ageH = m.deployedAt ? (now - new Date(m.deployedAt).getTime()) / 3_600_000 : undefined;
  if (ageH !== undefined && ageH < RUG_RULES.tooNewHours) return { status: "TOO_NEW", reason: `${Math.max(0, Math.round(ageH))}h old` };

  let drawdown: number | undefined;
  if (m.athMarketCap && m.marketCap !== undefined && m.athMarketCap > 0) {
    drawdown = Math.max(0, 1 - m.marketCap / m.athMarketCap);
    if (drawdown >= RUG_RULES.rugDrawdown && m.marketCap < RUG_RULES.rugMaxMcap) {
      return { status: "RUGGED", reason: `−${Math.round(drawdown * 100)}% from $${fmt(m.athMarketCap)} peak`, drawdown };
    }
  }
  if (!m.hasMarket) return { status: "UNKNOWN", reason: "no market data", drawdown };
  if (m.liquidityUsd !== undefined && m.liquidityUsd < RUG_RULES.deadLiquidity) return { status: "DEAD", reason: `liquidity $${fmt(m.liquidityUsd)}`, drawdown };
  if (m.marketCap !== undefined && m.marketCap < RUG_RULES.deadMcap) return { status: "DEAD", reason: `mcap $${fmt(m.marketCap)}`, drawdown };
  if (
    ageH !== undefined &&
    ageH > RUG_RULES.abandonedDays * 24 &&
    m.holders !== undefined &&
    m.holders < RUG_RULES.abandonedHolders &&
    !m.volume24h
  ) {
    return { status: "DEAD", reason: `abandoned: ${m.holders} holders, no volume`, drawdown };
  }
  const silent = m.lastTradeAt ? (now - Date.parse(m.lastTradeAt)) / 86_400_000 : 0;
  if (silent > RUG_RULES.silentDays) return { status: "DEAD", reason: `no trades in ${Math.round(silent)} days`, drawdown };
  return { status: "ALIVE", reason: m.marketCap !== undefined ? `mcap $${fmt(m.marketCap)}` : "trading", drawdown };
}

export function fmt(n: number): string {
  if (!isFinite(n)) return "?";
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(1) + "B";
  if (abs >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (abs >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(abs < 10 ? 2 : 0);
}

/** A wallet counts as a rugger from its launch record alone. */
export function isSerialRugger(l: { analysed: number; rugged: number; dead: number }): boolean {
  const bad = l.rugged + l.dead;
  return (l.analysed >= 3 && bad / l.analysed >= 0.6) || l.rugged >= 3;
}
