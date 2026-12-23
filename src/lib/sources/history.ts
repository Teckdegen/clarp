// Wallet & token history with two providers:
//  1. Etherscan-compatible explorers (Blockscout keyless, Etherscan v2 with key)
//  2. Alchemy alchemy_getAssetTransfers (free key) — the reliable path on Base, where Blockscout blocks API clients.
import type { Chain } from "../chains";
import { rpcUrl } from "../chains";
import { fetchJson } from "../http";
import { hasExplorer, tokenTransfers as explorerTokenTransfers, txlist, txlistInternal, type ExplorerTokenTx, type ExplorerTx } from "./explorer";

function alchemyUrl(chain: Chain) {
  const key = process.env.ALCHEMY_API_KEY;
  return key && chain.alchemy ? `https://${chain.alchemy}.g.alchemy.com/v2/${key}` : undefined;
}

export function hasAlchemy(chain: Chain) {
  return Boolean(alchemyUrl(chain));
}

/** Can we read transfer history on this chain at all? */
export function hasHistory(chain: Chain) {
  return hasAlchemy(chain) || hasExplorer(chain);
}

interface AlchemyTransfer {
  blockNum: string;
  hash: string;
  from: string;
  to: string | null;
  value: number | null;
  category: string;
  rawContract?: { value?: string; address?: string; decimal?: string };
  metadata?: { blockTimestamp?: string };
}

async function assetTransfers(chain: Chain, params: Record<string, unknown>, maxPages = 3, ttl = 300): Promise<AlchemyTransfer[]> {
  const url = alchemyUrl(chain);
  if (!url) throw new Error("no alchemy");
  const out: AlchemyTransfer[] = [];
  let pageKey: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await fetchJson<{ result?: { transfers: AlchemyTransfer[]; pageKey?: string }; error?: { message: string } }>(url, {
      method: "POST",
      body: { jsonrpc: "2.0", id: 1, method: "alchemy_getAssetTransfers", params: [{ fromBlock: "0x0", withMetadata: true, ...params, ...(pageKey ? { pageKey } : {}) }] },
      ttl,
    });
    if (r.error) throw new Error(`alchemy: ${r.error.message}`);
    out.push(...(r.result?.transfers ?? []));
    pageKey = r.result?.pageKey;
    if (!pageKey) break;
  }
  return out;
}

function toTokenTx(t: AlchemyTransfer): ExplorerTokenTx {
  const decimals = t.rawContract?.decimal ? parseInt(t.rawContract.decimal, 16) : 18;
  return {
    hash: t.hash,
    blockNumber: String(parseInt(t.blockNum, 16)),
    timeStamp: t.metadata?.blockTimestamp ? String(Math.floor(new Date(t.metadata.blockTimestamp).getTime() / 1000)) : "0",
    from: (t.from ?? "").toLowerCase(),
    to: (t.to ?? "").toLowerCase(),
    value: t.rawContract?.value ? BigInt(t.rawContract.value).toString() : "0",
    tokenDecimal: String(decimals),
    contractAddress: (t.rawContract?.address ?? "").toLowerCase(),
  };
}

/** ERC-20 transfers of one token, optionally only those touching `address`. */
export async function tokenTransfers(
  chain: Chain,
  contract: string,
  opts: { address?: string; sort?: "asc" | "desc"; limit?: number; pages?: number } = {},
): Promise<ExplorerTokenTx[]> {
  if (hasAlchemy(chain)) {
    const base = { category: ["erc20"], contractAddresses: [contract], order: opts.sort ?? "asc", maxCount: "0x3e8" };
    const lists = opts.address
      ? await Promise.all([assetTransfers(chain, { ...base, fromAddress: opts.address }), assetTransfers(chain, { ...base, toAddress: opts.address })])
      : [await assetTransfers(chain, base, opts.pages ?? 1)];
    const seen = new Set<string>();
    const all = lists.flat().filter((t) => {
      const k = `${t.hash}:${t.from}:${t.to}:${t.rawContract?.value}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return all.map(toTokenTx).slice(0, opts.limit ?? 1000);
  }
  return explorerTokenTransfers(chain, contract, { address: opts.address, sort: opts.sort, offset: opts.limit ?? 200 });
}

/** A wallet's own outgoing transactions (newest first). */
export async function walletTxs(chain: Chain, address: string, limit = 300): Promise<ExplorerTx[]> {
  if (hasExplorer(chain)) {
    try {
      return await txlist(chain, address, "desc", limit);
    } catch (e) {
      if (!hasAlchemy(chain)) throw e;
    }
  }
  const transfers = await assetTransfers(chain, { fromAddress: address, category: ["external"], order: "desc", maxCount: "0x64" }, 3);
  const seen = new Set<string>();
  return transfers
    .filter((t) => (seen.has(t.hash) ? false : (seen.add(t.hash), true)))
    .slice(0, limit)
    .map((t) => ({
      hash: t.hash,
      blockNumber: String(parseInt(t.blockNum, 16)),
      timeStamp: t.metadata?.blockTimestamp ? String(Math.floor(new Date(t.metadata.blockTimestamp).getTime() / 1000)) : "0",
      from: (t.from ?? "").toLowerCase(),
      to: (t.to ?? "").toLowerCase(),
      value: "0",
      isError: "0",
    }));
}

export { rpcUrl };

export interface Outflow {
  to: string;
  value: number;
  hash: string;
  at?: string;
}

/** Native-coin transfers OUT of a wallet (who did it fund?), newest first. */
export async function outgoingTransfers(chain: Chain, address: string, limit = 200): Promise<Outflow[]> {
  const a = address.toLowerCase();
  if (hasAlchemy(chain)) {
    const cats = chain.key === "ethereum" || chain.key === "base" || chain.key === "arbitrum" ? ["external", "internal"] : ["external"];
    const t = await assetTransfers(chain, { fromAddress: a, category: cats, order: "desc", maxCount: "0x3e8", excludeZeroValue: true }, 1);
    return t
      .filter((x) => x.to && (x.value ?? 0) > 0)
      .slice(0, limit)
      .map((x) => ({ to: x.to!.toLowerCase(), value: x.value ?? 0, hash: x.hash, at: x.metadata?.blockTimestamp }));
  }
  const [ext, int] = await Promise.all([
    txlist(chain, a, "desc", limit).catch(() => [] as ExplorerTx[]),
    txlistInternal(chain, a, "desc", Math.min(limit, 100)).catch(() => [] as ExplorerTx[]),
  ]);
  return [...ext, ...int]
    .filter((t) => t.from?.toLowerCase() === a && t.to && t.value !== "0" && t.isError !== "1")
    .map((t) => ({ to: t.to.toLowerCase(), value: Number(t.value) / 1e18, hash: t.hash, at: new Date(Number(t.timeStamp) * 1000).toISOString() }));
}

export interface Payments {
  /** recipient -> what it got, most recent payment first */
  to: Map<string, { value: number; at?: string; hash: string; count: number }>;
  /** payments read */
  read: number;
  /** oldest payment read (ISO) */
  since?: string;
  /** stopped at the cap: the funder paid more than we read */
  capped: boolean;
}

/**
 * Everyone this address sent native coin to, newest first, up to `max` payments.
 * Works on huge wallets (exchanges, million-tx hubs): Alchemy pages 1,000 transfers at a time.
 */
export async function paymentsFrom(chain: Chain, address: string, max = 10_000): Promise<Payments> {
  const a = address.toLowerCase();
  const pages = Math.max(1, Math.ceil(max / 1000));
  let rows: { to: string; value: number; hash: string; at?: string }[] = [];
  let capped = false;
  if (hasAlchemy(chain)) {
    const cats = chain.key === "ethereum" || chain.key === "base" || chain.key === "arbitrum" ? ["external", "internal"] : ["external"];
    const t = await assetTransfers(chain, { fromAddress: a, category: cats, order: "desc", maxCount: "0x3e8", excludeZeroValue: true }, pages);
    capped = t.length >= pages * 1000;
    rows = t.filter((x) => x.to && (x.value ?? 0) > 0).map((x) => ({ to: x.to!.toLowerCase(), value: x.value ?? 0, hash: x.hash, at: x.metadata?.blockTimestamp }));
  } else {
    rows = await outgoingTransfers(chain, a, Math.min(max, 1000));
    capped = rows.length >= Math.min(max, 1000);
  }
  const to = new Map<string, { value: number; at?: string; hash: string; count: number }>();
  for (const r of rows) {
    const cur = to.get(r.to);
    if (cur) {
      cur.value += r.value;
      cur.count++;
    } else to.set(r.to, { value: r.value, at: r.at, hash: r.hash, count: 1 });
  }
  const times = rows.map((r) => r.at).filter(Boolean) as string[];
  return { to, read: rows.length, since: times.length ? times.reduce((m, x) => (x < m ? x : m)) : undefined, capped };
}

/** v5 token addresses all end in "cccc". Every one a wallet holds on this chain, as raw balances. */
export async function v5Balances(chain: Chain, wallet: string): Promise<{ address: string; raw: bigint }[]> {
  const url = alchemyUrl(chain);
  if (!url) return [];
  const out: { address: string; raw: bigint }[] = [];
  let pageKey: string | undefined;
  for (let i = 0; i < 10; i++) {
    const r = await fetchJson<{ result?: { tokenBalances: { contractAddress: string; tokenBalance: string | null }[]; pageKey?: string }; error?: { message: string } }>(url, {
      method: "POST",
      body: { jsonrpc: "2.0", id: 1, method: "alchemy_getTokenBalances", params: [wallet, "erc20", { maxCount: 100, ...(pageKey ? { pageKey } : {}) }] },
      ttl: 120,
    });
    if (r.error) throw new Error(`alchemy: ${r.error.message}`);
    for (const t of r.result?.tokenBalances ?? []) {
      if (!/cccc$/i.test(t.contractAddress) || !t.tokenBalance || t.tokenBalance === "0x") continue;
      const raw = BigInt(t.tokenBalance);
      if (raw > 0n) out.push({ address: t.contractAddress.toLowerCase(), raw });
    }
    pageKey = r.result?.pageKey;
    if (!pageKey) break;
  }
  return out;
}

/** The chain's newest block, never cached. */
export async function latestBlock(chain: Chain): Promise<number> {
  const url = rpcUrl(chain);
  if (!url) throw new Error("no RPC");
  const r = await fetchJson<{ result?: string }>(url, { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }, ttl: 0 });
  if (!r.result) throw new Error("no block");
  return parseInt(r.result, 16);
}

/** Every move of a token since a block, oldest first. Barely cached, so alerts stay fresh. */
export async function movesSince(chain: Chain, token: string, block: number): Promise<ExplorerTokenTx[]> {
  if (!hasAlchemy(chain)) throw new Error("no live feed for this chain");
  return (await assetTransfers(chain, { category: ["erc20"], contractAddresses: [token], order: "asc", maxCount: "0x3e8", fromBlock: `0x${block.toString(16)}` }, 3, 15)).map(toTokenTx);
}
