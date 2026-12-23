// Solana, free and keyless: public RPCs for who funded a wallet, pump.fun and Raydium LaunchLab
// (LetsBonk, StonkFun and friends) for what it launched, deBridge and Mayan for who bridged to whom.
import { fetchJson } from "../http";

/** The first one keeps full history; the second is only a backup, so its "nothing found" isn't trusted. */
const RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const SOL_CHAIN_DEBRIDGE = 7565164;
/** Base58 is case sensitive: never lowercase these. */
export const isSolAddress = (a?: string): a is string => Boolean(a && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a));

async function rpc<T>(method: string, params: unknown[]): Promise<{ value: T; backup: boolean }> {
  let last: unknown;
  for (const [i, url] of RPCS.entries()) {
    try {
      const r = await fetchJson<{ result?: T; error?: { message: string } }>(url, { method: "POST", body: { jsonrpc: "2.0", id: 1, method, params }, ttl: 600, timeoutMs: 10000 });
      if (r.error) throw new Error(r.error.message);
      return { value: r.result as T, backup: i > 0 };
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

export interface SolCoin {
  mint: string;
  name?: string;
  symbol?: string;
  image?: string;
  launchpad: string;
  createdAt?: string;
  marketCap?: number;
  athMarketCap?: number;
  liquidityUsd?: number;
  lastTradeAt?: string;
}

const iso = (ms?: number) => (ms && Number.isFinite(ms) ? new Date(ms).toISOString() : undefined);
const image = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);

/** pump.fun hands out at most 50 coins per page; `total` is the real count. */
export async function pumpCoins(wallet: string): Promise<{ total: number; coins: SolCoin[] }> {
  const r = await fetchJson<{
    count?: number;
    coins?: { mint: string; name?: string; symbol?: string; image_uri?: string; creator?: string; created_timestamp?: number; usd_market_cap?: number; ath_market_cap?: number; canonical_pool_liquidity_usd?: number | null; last_trade_timestamp?: number }[];
  }>(`https://frontend-api-v3.pump.fun/coins-v2/user-created-coins/${wallet}?offset=0&limit=50&includeNsfw=true`, { ttl: 600, timeoutMs: 12000 });
  if (!Array.isArray(r.coins)) throw new Error("pump.fun sent an unexpected answer");
  const coins = r.coins
    .filter((c) => c.creator === wallet)
    .map((c) => ({
      mint: c.mint,
      name: c.name,
      symbol: c.symbol,
      image: image(c.image_uri),
      launchpad: "pump.fun",
      createdAt: iso(c.created_timestamp),
      marketCap: c.usd_market_cap,
      athMarketCap: c.ath_market_cap,
      liquidityUsd: c.canonical_pool_liquidity_usd ?? undefined,
      lastTradeAt: iso(c.last_trade_timestamp),
    }));
  return { total: Math.max(r.count ?? 0, coins.length), coins };
}

/** Raydium LaunchLab: the platform's own name says which launchpad it was. */
export async function launchLabCoins(wallet: string): Promise<{ total: number; coins: SolCoin[] }> {
  const r = await fetchJson<{
    success?: boolean;
    data?: { rows?: { mint: string; name?: string; symbol?: string; imgUrl?: string; creator?: string; createAt?: number; marketCap?: number; platformInfo?: { name?: string } }[] };
  }>(`https://launch-mint-v1.raydium.io/get/by/user?wallet=${wallet}&size=100`, { ttl: 600, timeoutMs: 12000 });
  if (!r.data?.rows) throw new Error("LaunchLab sent an unexpected answer");
  const coins = r.data.rows
    .filter((c) => c.creator === wallet)
    .map((c) => ({ mint: c.mint, name: c.name, symbol: c.symbol, image: image(c.imgUrl), launchpad: c.platformInfo?.name || "LaunchLab", createdAt: iso(c.createAt), marketCap: c.marketCap }));
  return { total: coins.length, coins };
}

const PAGE = 1000;
const MAX_PAGES = 3;

interface ParsedIx {
  parsed?: { type?: string; info?: { source?: string; destination?: string; newAccount?: string; lamports?: number } };
}
interface ParsedTx {
  blockTime?: number;
  transaction: { message: { instructions: ParsedIx[] } };
  meta?: { innerInstructions?: { instructions: ParsedIx[] }[] };
}

/** Who sent the wallet SOL in this transaction. Pure. */
export function solSender(tx: ParsedTx, wallet: string): { from: string; sol: number } | undefined {
  const all = [...tx.transaction.message.instructions, ...(tx.meta?.innerInstructions ?? []).flatMap((x) => x.instructions)];
  for (const { parsed } of all) {
    const i = parsed?.info;
    if (!i?.source || !i.lamports || i.source === wallet) continue;
    if (i.destination === wallet || i.newAccount === wallet) return { from: i.source, sol: i.lamports / 1e9 };
  }
  return undefined;
}

export interface SolFunding {
  /** thousands of transactions: an exchange, bot or service, so following it means nothing */
  busy: boolean;
  from?: string;
  sol?: number;
  at?: string;
  tx?: string;
}

/** The wallet's oldest transactions, and who first sent it SOL. Throws when it couldn't be read. */
export async function solFunding(wallet: string): Promise<SolFunding> {
  let before: string | undefined;
  let oldest: { signature: string; err: unknown }[] = [];
  for (let i = 0; ; i++) {
    if (i === MAX_PAGES) return { busy: true };
    const { value, backup } = await rpc<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [wallet, { limit: PAGE, ...(before ? { before } : {}) }]);
    if (backup && value.length < PAGE) throw new Error("Solana history unavailable");
    if (value.length) oldest = [...oldest, ...value].slice(-20);
    if (value.length < PAGE) break;
    before = value[value.length - 1].signature;
  }
  for (const s of oldest.filter((x) => !x.err).reverse().slice(0, 4)) {
    const { value: tx } = await rpc<ParsedTx | null>("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]);
    const hit = tx && solSender(tx, wallet);
    if (hit) return { busy: false, ...hit, at: iso((tx.blockTime ?? 0) * 1000), tx: s.signature };
  }
  return { busy: false };
}

export interface SolLink {
  address: string;
  /** "out": the dev bridged to it. "in": it bridged money to the dev. */
  dir: "in" | "out";
  bridge: string;
}

async function mayan(evm: string): Promise<SolLink[]> {
  type R = { data?: { trader?: string; destAddress?: string; sourceChain?: string; destChain?: string }[] };
  const get = (k: string) => fetchJson<R>(`https://explorer-api.mayan.finance/v3/swaps?limit=50&${k}=${evm}`, { ttl: 1800, timeoutMs: 12000 });
  const [sent, got] = await Promise.all([get("trader"), get("destAddress")]);
  const same = (a?: string) => a?.toLowerCase() === evm;
  return [
    ...(sent.data ?? []).filter((x) => same(x.trader) && isSolAddress(x.destAddress)).map((x) => ({ address: x.destAddress!, dir: "out" as const, bridge: "Mayan" })),
    ...(got.data ?? []).filter((x) => same(x.destAddress) && isSolAddress(x.trader)).map((x) => ({ address: x.trader!, dir: "in" as const, bridge: "Mayan" })),
  ];
}

async function debridge(evm: string): Promise<SolLink[]> {
  type Str = { stringValue?: string };
  const list = (give: number[], take: number[]) =>
    fetchJson<{ orders?: { orderId: Str }[] }>("https://stats-api.dln.trade/api/Orders/filteredList", {
      method: "POST",
      body: { giveChainIds: give, takeChainIds: take, orderStates: [], externalCallStates: [], filter: evm, skip: 0, take: 4 },
      ttl: 1800,
      timeoutMs: 12000,
    });
  const lists = await Promise.all([list([SOL_CHAIN_DEBRIDGE], []), list([], [SOL_CHAIN_DEBRIDGE])]);
  const ids = [...new Set(lists.flatMap((l) => (l.orders ?? []).map((o) => o.orderId.stringValue)).filter((x): x is string => Boolean(x && /^0x[0-9a-f]{64}$/.test(x))))];
  const orders = await Promise.all(ids.map((id) => fetchJson<{ makerSrc?: Str; receiverDst?: Str }>(`https://stats-api.dln.trade/api/Orders/${id}`, { ttl: 86400, timeoutMs: 12000 })));
  const out: SolLink[] = [];
  for (const o of orders) {
    const from = o.makerSrc?.stringValue;
    const to = o.receiverDst?.stringValue;
    if (from?.toLowerCase() === evm && isSolAddress(to)) out.push({ address: to, dir: "out", bridge: "deBridge" });
    if (to?.toLowerCase() === evm && isSolAddress(from)) out.push({ address: from, dir: "in", bridge: "deBridge" });
  }
  return out;
}

/** Solana wallets on the other end of this EVM wallet's bridge transfers. `failed` names bridges that didn't answer. */
export async function solanaLinks(evm: string): Promise<{ links: SolLink[]; failed: string[] }> {
  const a = evm.toLowerCase();
  const failed: string[] = [];
  const [m, d] = await Promise.all([
    mayan(a).catch(() => (failed.push("Mayan"), [])),
    debridge(a).catch(() => (failed.push("deBridge"), [])),
  ]);
  return { links: [...m, ...d], failed };
}
