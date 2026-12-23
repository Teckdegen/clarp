// Every token a wallet launched, across chains and launchpads, and whether each one rugged.
import { CHAIN_LIST, chainById, chainByKey, type Chain, type ChainKey } from "../chains";
import { pool } from "../http";
import { LAUNCHPAD_FACTORIES } from "../labels";
import { clankerDeployedBy, clankerVersion, type ClankerToken } from "../sources/clanker";
import { hasHistory, walletTxs } from "../sources/history";
import { bestPair, dexTokens, geckoPriceRange, geckoTokens } from "../sources/market";
import { getReceipt, hasRpc, mintedTokens } from "../sources/rpc";
import type { Launch, LaunchHistory } from "../types";
import { classifyLaunch } from "./classify";
import { short } from "./step";

/** Quote / wrapped tokens that also get "minted" in launch txs and are never the launched token. */
const NOT_LAUNCHED = new Set([
  "0x4200000000000000000000000000000000000006", // WETH (OP stack)
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", // WETH mainnet
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", // WBNB
  "0x82af49447d8a07e3bd95bd0d56f35241523fbab1", // WETH arbitrum
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73", // WETH robinhood
]);

const KNOWN_PADS = new Set(Object.values(LAUNCHPAD_FACTORIES));

const MAX_ANALYSE = 60;
const MAX_ATH_LOOKUPS = 12;
const MAX_RECEIPTS_PER_CHAIN = 20;

function fromClanker(t: ClankerToken): Launch | undefined {
  const chain = chainById(t.chain_id);
  if (!chain) return undefined;
  const m = t.related?.market;
  return {
    chain: chain.key,
    address: t.contract_address.toLowerCase(),
    name: t.name,
    symbol: t.symbol,
    image: t.img_url || undefined,
    launchpad: clankerVersion(t.type),
    deployedAt: t.deployed_at ?? t.created_at,
    marketCap: m?.marketCap,
    liquidityUsd: m?.liquidityUsd,
    holders: m?.holders,
    status: "UNKNOWN",
    // stash for classification
    ...({ _volume: m?.volume24h, _pool: t.pool_address, _price: m?.priceUsd ?? t.priceUsd, _hasMarket: Boolean(m) } as object),
  };
}

/**
 * Non-Clanker launches on any chain: look at the wallet's own recent txs, read the receipts,
 * and pick up tokens minted inside them (how launchpad factories and direct deploys show up).
 */
async function genericLaunches(chain: Chain, wallet: string, skipTx: Set<string>): Promise<Launch[]> {
  if (!hasHistory(chain) || !hasRpc(chain)) return [];
  const txs = await walletTxs(chain, wallet, 300);
  const own = txs.filter((tx) => tx.from?.toLowerCase() === wallet && tx.isError !== "1" && !skipTx.has(tx.hash.toLowerCase()));
  const hasMethodNames = own.some((tx) => tx.functionName !== undefined);
  const candidates = own.filter(
    (tx) =>
      Boolean(tx.contractAddress) ||
      !tx.to ||
      Boolean(LAUNCHPAD_FACTORIES[tx.to.toLowerCase()]) ||
      // explorers give method names; without them (Alchemy) every recent tx is a candidate
      (hasMethodNames ? /deploy|create|launch/i.test(tx.functionName ?? "") : true),
  );
  // known launchpads first: without method names only a dozen transactions get opened
  const known = (tx: (typeof own)[number]) => Boolean(tx.to && LAUNCHPAD_FACTORIES[tx.to.toLowerCase()]);
  candidates.sort((a, b) => Number(known(b)) - Number(known(a)));
  const picked = candidates.slice(0, hasMethodNames ? MAX_RECEIPTS_PER_CHAIN : 12);
  const found = await pool(picked, 4, async (tx) => {
    const receipt = await getReceipt(chain, tx.hash);
    if (!receipt) return undefined;
    const minted = mintedTokens(receipt).filter((a) => !NOT_LAUNCHED.has(a));
    const direct = (tx.contractAddress || receipt.contractAddress || "").toLowerCase();
    const token = direct && minted.includes(direct) ? direct : minted[0];
    if (!token) return undefined;
    const to = tx.to?.toLowerCase();
    return {
      chain: chain.key,
      address: token,
      launchpad: (to && LAUNCHPAD_FACTORIES[to]) ?? (direct ? "direct deploy" : `factory ${short(to)}`),
      deployedAt: new Date(Number(tx.timeStamp) * 1000).toISOString(),
      status: "UNKNOWN",
    } satisfies Launch;
  });
  return found.filter(Boolean) as Launch[];
}

export async function launchHistory(
  wallets: string[],
  opts: { chains?: ChainKey[]; onProgress?: (msg: string) => void } = {},
): Promise<LaunchHistory> {
  const notes: string[] = [];
  const byKey = new Map<string, Launch>();
  const clankerTx = new Set<string>();
  let clankerTotal = 0;

  // 1) Clanker index (all chains Clanker knows about).
  for (const w of wallets.slice(0, 3)) {
    try {
      const { tokens, total } = await clankerDeployedBy(w);
      clankerTotal += total;
      for (const t of tokens) {
        if (t.tx_hash) clankerTx.add(t.tx_hash.toLowerCase());
        const l = fromClanker(t);
        if (l) byKey.set(`${l.chain}:${l.address}`, l);
      }
      if (total > tokens.length) notes.push(`${short(w)} has ${total} Clanker launches; analysed the newest ${tokens.length}.`);
    } catch (e) {
      notes.push(`Clanker lookup failed for ${short(w)}: ${(e as Error).message}`);
    }
  }
  opts.onProgress?.(`${byKey.size} Clanker launches`);

  // 2) Other launchpads + direct deploys, per chain, for the primary wallet.
  const chains = (opts.chains ?? CHAIN_LIST.map((c) => c.key)).map((k) => chainByKey(k)!).filter(Boolean);
  const checked: ChainKey[] = [];
  const primary = wallets[0];
  await pool(chains, 3, async (chain) => {
    if (!hasHistory(chain) || !hasRpc(chain)) {
      // no history source for this chain: skip it quietly
      return;
    }
    try {
      const found = await genericLaunches(chain, primary, clankerTx);
      checked.push(chain.key);
      for (const l of found) if (!byKey.has(`${l.chain}:${l.address}`)) byKey.set(`${l.chain}:${l.address}`, l);
    } catch (e) {
      notes.push(`${chain.name}: ${(e as Error).message}`);
    }
  });
  opts.onProgress?.(`${byKey.size} launches across ${checked.length} chains`);

  // 3) Market data for everything not already priced by Clanker.
  const all = [...byKey.values()].sort((a, b) => (b.deployedAt ?? "").localeCompare(a.deployedAt ?? ""));
  const toAnalyse = all.slice(0, MAX_ANALYSE);
  const grouped = new Map<ChainKey, Launch[]>();
  for (const l of toAnalyse) if (l.marketCap === undefined) grouped.set(l.chain, [...(grouped.get(l.chain) ?? []), l]);
  for (const [key, list] of grouped) {
    const chain = chainByKey(key)!;
    try {
      const pairs = await dexTokens(chain, list.map((l) => l.address));
      for (const l of list) {
        const p = bestPair(pairs, l.address);
        if (!p) continue;
        Object.assign(l, {
          name: l.name ?? p.baseToken.name,
          symbol: l.symbol ?? p.baseToken.symbol,
          marketCap: p.marketCap ?? p.fdv,
          liquidityUsd: p.liquidity?.usd,
          _volume: p.volume?.h24,
          _pool: p.pairAddress,
          _price: p.priceUsd ? Number(p.priceUsd) : undefined,
          _hasMarket: true,
        });
      }
      const dropped = list.filter((l) => l.marketCap === undefined);
      const gecko = await geckoTokens(chain, dropped.map((l) => l.address)).catch(() => undefined);
      for (const l of dropped) {
        const g = gecko?.get(l.address);
        if (!g) continue;
        Object.assign(l, { name: l.name ?? g.name, symbol: l.symbol ?? g.symbol, marketCap: g.marketCap, liquidityUsd: g.liquidityUsd, _volume: g.volume24h, _price: g.priceUsd, _hasMarket: g.marketCap !== undefined || (g.liquidityUsd !== undefined && g.liquidityUsd < 1000) });
      }
    } catch (e) {
      notes.push(`DexScreener ${chain.name}: ${(e as Error).message}`);
    }
  }

  // 4) All-time-high for the most recent launches (rate-limited source).
  const athTargets = toAnalyse.filter((l: any) => l._pool && l._price && l.marketCap).slice(0, MAX_ATH_LOOKUPS);
  await pool(athTargets, 2, async (l: any) => {
    const chain = chainByKey(l.chain)!;
    const range = await geckoPriceRange(chain, l._pool);
    if (range && l._price > 0) l.athMarketCap = Math.max(l.marketCap, (range.ath * l.marketCap) / l._price);
  });

  // 5) Classify.
  let rugged = 0,
    dead = 0,
    alive = 0,
    tooNew = 0;
  for (const l of toAnalyse as any[]) {
    const c = classifyLaunch({
      deployedAt: l.deployedAt,
      marketCap: l.marketCap,
      liquidityUsd: l.liquidityUsd,
      holders: l.holders,
      volume24h: l._volume,
      athMarketCap: l.athMarketCap,
      hasMarket: Boolean(l._hasMarket),
    });
    l.status = c.status;
    l.reason = c.reason;
    l.drawdown = c.drawdown;
    if (c.status === "RUGGED") rugged++;
    else if (c.status === "DEAD") dead++;
    else if (c.status === "ALIVE") alive++;
    else if (c.status === "TOO_NEW") tooNew++;
    delete l._volume;
    delete l._pool;
    delete l._price;
    delete l._hasMarket;
  }
  const analysed = rugged + dead + alive;
  const shown = toAnalyse.filter((l) => !(l.status === "UNKNOWN" && !l.symbol && !KNOWN_PADS.has(l.launchpad ?? "")));
  return {
    total: Math.max(shown.length + (all.length - toAnalyse.length), clankerTotal),
    analysed,
    rugged,
    dead,
    alive,
    tooNew,
    launches: shown,
    chainsChecked: checked,
    notes,
  };
}

/** Cheap rug count from the Clanker index only (used for every hop of a funding trace). */
export async function quickClankerRecord(wallet: string): Promise<{ launches: number; rugs: number; analysed: number }> {
  const { tokens, total } = await clankerDeployedBy(wallet, 2);
  let rugs = 0,
    analysed = 0;
  for (const t of tokens) {
    const m = t.related?.market;
    const c = classifyLaunch({
      deployedAt: t.deployed_at,
      marketCap: m?.marketCap,
      liquidityUsd: m?.liquidityUsd,
      holders: m?.holders,
      volume24h: m?.volume24h,
      hasMarket: Boolean(m),
    });
    if (c.status === "RUGGED" || c.status === "DEAD") rugs++;
    if (c.status === "RUGGED" || c.status === "DEAD" || c.status === "ALIVE") analysed++;
  }
  return { launches: total, rugs, analysed };
}
