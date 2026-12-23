// DexScreener + GeckoTerminal: free, keyless.
import type { Chain } from "../chains";
import { fetchJson } from "../http";

export interface DexPair {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: { address: string; name: string; symbol: string };
  quoteToken: { address: string; symbol: string };
  priceUsd?: string;
  priceChange?: { m5?: number; h1?: number; h24?: number };
  txns?: { m5?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  info?: { imageUrl?: string; websites?: { url: string; label?: string }[]; socials?: { url: string; type: string }[] };
}

/** Pairs for up to 30 token addresses on one chain. */
export async function dexTokens(chain: Chain, addresses: string[]): Promise<DexPair[]> {
  if (!chain.dexscreener || !addresses.length) return [];
  const out: DexPair[] = [];
  for (let i = 0; i < addresses.length; i += 30) {
    const batch = addresses.slice(i, i + 30).join(",");
    const r = await fetchJson<DexPair[]>(`https://api.dexscreener.com/tokens/v1/${chain.dexscreener}/${batch}`, { ttl: 120 });
    if (Array.isArray(r)) out.push(...r);
  }
  return out;
}

/** Find which chains a token lives on (used to resolve a bare address). */
export async function dexSearchToken(address: string): Promise<DexPair[]> {
  const r = await fetchJson<{ pairs: DexPair[] | null }>(`https://api.dexscreener.com/latest/dex/tokens/${address}`, { ttl: 120 });
  return r.pairs ?? [];
}

/** The token a DexScreener pool page is about. */
export async function dexPoolToken(chain: string, pool: string): Promise<string | undefined> {
  if (!/^[a-z0-9]+$/.test(chain) || !/^0x[0-9a-f]{40,64}$/.test(pool)) return undefined;
  const r = await fetchJson<{ pairs?: DexPair[] | null }>(`https://api.dexscreener.com/latest/dex/pairs/${chain}/${pool}`, { ttl: 600 });
  return r.pairs?.[0]?.baseToken.address.toLowerCase();
}

/** Best (most liquid) pair for a token from a list of pairs. */
export function bestPair(pairs: DexPair[], token: string): DexPair | undefined {
  return pairs
    .filter((p) => p.baseToken.address.toLowerCase() === token.toLowerCase())
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
}

/**
 * Daily candles for a pool: [timestamp, open, high, low, close, volume].
 * Returns all-time-high price and the latest close.
 */
export async function geckoPriceRange(chain: Chain, pool: string): Promise<{ ath: number; last: number; days: number } | undefined> {
  if (!chain.gecko) return undefined;
  const r = await fetchJson<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
    `https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${pool}/ohlcv/day?limit=1000`,
    { ttl: 3600 },
  );
  const list = r.data?.attributes?.ohlcv_list ?? [];
  if (!list.length) return undefined;
  // newest first
  const ath = Math.max(...list.map((c) => c[2]));
  const last = list[0][4];
  return { ath, last, days: list.length };
}

// ---------------------------------------------------------------------------
// Trading flow: GeckoTerminal pool windows + the last ~300 trades with the wallet that made each one.

export interface GeckoWindow {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
  traders?: number;
  volumeUsd?: number;
}

export interface GeckoTrade {
  kind: "buy" | "sell";
  wallet: string;
  usd: number;
  at: string;
  block: number;
  tx: string;
}

/** Pool windows (5m..24h). Clanker v4/v5 pool ids work as GeckoTerminal pool addresses. */
export async function geckoPool(chain: Chain, pool: string): Promise<{ windows: Record<string, GeckoWindow>; createdAt?: string } | undefined> {
  if (!chain.gecko) return undefined;
  try {
    const r = await fetchJson<{
      data?: { attributes?: { transactions?: Record<string, { buys: number; sells: number; buyers: number; sellers: number; unique_traders?: number }>; volume_usd?: Record<string, string>; pool_created_at?: string } };
    }>(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${pool}`, { ttl: 120 });
    const a = r.data?.attributes;
    if (!a?.transactions) return undefined;
    const windows: Record<string, GeckoWindow> = {};
    for (const [k, v] of Object.entries(a.transactions)) {
      windows[k] = { buys: v.buys, sells: v.sells, buyers: v.buyers, sellers: v.sellers, traders: v.unique_traders, volumeUsd: a.volume_usd?.[k] !== undefined ? Number(a.volume_usd[k]) : undefined };
    }
    return { windows, createdAt: a.pool_created_at };
  } catch {
    return undefined;
  }
}

export async function geckoTrades(chain: Chain, pool: string): Promise<GeckoTrade[]> {
  if (!chain.gecko) return [];
  try {
    const r = await fetchJson<{
      data?: { attributes: { kind: string; tx_from_address: string; volume_in_usd: string; block_timestamp: string; block_number: number; tx_hash: string; is_anomalous?: boolean } }[];
    }>(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${pool}/trades`, { ttl: 120 });
    return (r.data ?? [])
      .filter((d) => !d.attributes.is_anomalous)
      .map((d) => ({
        kind: d.attributes.kind === "sell" ? "sell" : "buy",
        wallet: d.attributes.tx_from_address.toLowerCase(),
        usd: Number(d.attributes.volume_in_usd) || 0,
        at: d.attributes.block_timestamp,
        block: d.attributes.block_number,
        tx: d.attributes.tx_hash,
      }));
  } catch {
    return [];
  }
}

/** The token's main pool on GeckoTerminal (highest 24h volume, then reserve). */
export async function geckoTopPool(chain: Chain, token: string): Promise<{ address: string; createdAt?: string } | undefined> {
  if (!chain.gecko) return undefined;
  try {
    const r = await fetchJson<{ data?: { attributes: { address: string; pool_created_at?: string; reserve_in_usd?: string; volume_usd?: { h24?: string } } }[] }>(
      `https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/tokens/${token}/pools`,
      { ttl: 300 },
    );
    const pools = (r.data ?? []).map((d) => d.attributes);
    pools.sort((a, b) => Number(b.volume_usd?.h24 ?? 0) - Number(a.volume_usd?.h24 ?? 0) || Number(b.reserve_in_usd ?? 0) - Number(a.reserve_in_usd ?? 0));
    const p = pools[0];
    return p ? { address: p.address.toLowerCase(), createdAt: p.pool_created_at } : undefined;
  } catch {
    return undefined;
  }
}

/** [unix seconds, close USD price of `token`] candles: minute candles from launch (dense where trading happened) + hourly for the rest. */
export async function geckoPriceHistory(chain: Chain, pool: string, token: string, launchedAt?: string): Promise<{ minute: [number, number][]; hour: [number, number][] }> {
  const empty = { minute: [] as [number, number][], hour: [] as [number, number][] };
  if (!chain.gecko) return empty;
  const base = `https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${pool}/ohlcv`;
  type R = { data?: { attributes?: { ohlcv_list?: number[][] } } };
  const pick = (r: R) => (r.data?.attributes?.ohlcv_list ?? []).map((c) => [c[0], c[4]] as [number, number]).filter(([, p]) => p > 0);
  const launch = launchedAt ? Math.floor(Date.parse(launchedAt) / 1000) : undefined;
  const [hour, early, recent] = await Promise.all([
    fetchJson<R>(`${base}/hour?aggregate=1&limit=1000&currency=usd&token=${token}`, { ttl: 300 }).then(pick).catch(() => []),
    launch
      ? fetchJson<R>(`${base}/minute?aggregate=1&limit=1000&currency=usd&token=${token}&before_timestamp=${launch + 1000 * 60}`, { ttl: 600 }).then(pick).catch(() => [])
      : Promise.resolve([] as [number, number][]),
    fetchJson<R>(`${base}/minute?aggregate=1&limit=1000&currency=usd&token=${token}`, { ttl: 300 }).then(pick).catch(() => []),
  ]);
  const seen = new Map<number, number>();
  for (const [t, p] of [...early, ...recent]) seen.set(t, p);
  return { minute: [...seen.entries()].sort((a, b) => a[0] - b[0]), hour: hour.sort((a, b) => a[0] - b[0]) };
}

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** OHLCV for the chart, at a resolution that fits the token's age (5 min < 3 days < 1 h < 40 days < 4 h). */
export async function geckoCandles(chain: Chain, pool: string, token: string, launchedAt?: string): Promise<{ frame: string; candles: Candle[] }> {
  if (!chain.gecko) return { frame: "", candles: [] };
  const ageDays = launchedAt ? (Date.now() - Date.parse(launchedAt)) / 86400_000 : 30;
  const [tf, agg, frame] = ageDays < 3 ? ["minute", 5, "5m"] : ageDays < 40 ? ["hour", 1, "1h"] : ["hour", 4, "4h"];
  const url = `https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/pools/${pool}/ohlcv/${tf}?aggregate=${agg}&limit=1000&currency=usd&token=${token}`;
  type R = { data?: { attributes?: { ohlcv_list?: number[][] } } };
  try {
    // GeckoTerminal's free tier allows ~30 calls a minute; a scan bursts, so wait and retry once
    const r = await fetchJson<R>(url, { ttl: 300 }).catch(async () => {
      await new Promise((ok) => setTimeout(ok, 2500));
      return fetchJson<R>(url, { ttl: 300 });
    });
    const candles = (r.data?.attributes?.ohlcv_list ?? [])
      .map((c) => ({ t: c[0], o: c[1], h: c[2], l: c[3], c: c[4], v: c[5] }))
      .filter((c) => c.c > 0)
      .sort((a, b) => a.t - b.t);
    return { frame, candles };
  } catch {
    return { frame, candles: [] };
  }
}

/** ETH in USD at a past moment (DefiLlama, keyless). */
export async function ethPriceAt(unix: number): Promise<number | undefined> {
  const r = await fetchJson<{ coins?: Record<string, { price?: number }> }>(`https://coins.llama.fi/prices/historical/${unix}/coingecko:ethereum`, { ttl: 3600, timeoutMs: 8000 }).catch(() => undefined);
  return r?.coins?.["coingecko:ethereum"]?.price;
}

export interface GeckoToken {
  name?: string;
  symbol?: string;
  priceUsd?: number;
  marketCap?: number;
  liquidityUsd?: number;
  volume24h?: number;
}

/** Up to 30 tokens in one call. Still knows tokens DexScreener dropped because nobody trades them anymore. */
export async function geckoTokens(chain: Chain, addresses: string[]): Promise<Map<string, GeckoToken>> {
  const out = new Map<string, GeckoToken>();
  if (!chain.gecko || !addresses.length) return out;
  const r = await fetchJson<{
    data?: { attributes: { address: string; name?: string; symbol?: string; price_usd?: string | null; fdv_usd?: string | null; market_cap_usd?: string | null; total_reserve_in_usd?: string | null; volume_usd?: { h24?: string | null } } }[];
  }>(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/tokens/multi/${addresses.slice(0, 30).join(",")}`, { ttl: 600 });
  const n = (v?: string | null) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? undefined : Number(v));
  for (const { attributes: a } of r.data ?? [])
    out.set(a.address.toLowerCase(), { name: a.name, symbol: a.symbol, priceUsd: n(a.price_usd), marketCap: n(a.market_cap_usd) ?? n(a.fdv_usd), liquidityUsd: n(a.total_reserve_in_usd), volume24h: n(a.volume_usd?.h24) });
  return out;
}
