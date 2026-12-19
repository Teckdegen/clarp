// Etherscan-compatible explorer API. Tries Blockscout (free, keyless) first, then Etherscan v2 (one key, many chains).
import type { Chain } from "../chains";
import { blockscoutUrl } from "../chains";
import { fetchJson, HttpError } from "../http";

export interface ExplorerTx {
  hash: string;
  blockNumber: string;
  timeStamp: string;
  from: string;
  to: string;
  value: string;
  contractAddress?: string;
  isError?: string;
  functionName?: string;
  methodId?: string;
  input?: string;
}

export interface ExplorerTokenTx {
  hash: string;
  blockNumber: string;
  timeStamp: string;
  from: string;
  to: string;
  value: string;
  tokenDecimal: string;
  contractAddress: string;
}

type Params = Record<string, string | number>;

async function blockscoutCall<T>(chain: Chain, params: Params, ttl: number): Promise<T> {
  const base = blockscoutUrl(chain);
  if (!base) throw new Error("no blockscout");
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const r = await fetchJson<{ status: string; message: string; result: T }>(`${base}/api?${qs}`, { ttl });
  return unwrap(r);
}

/** Chains Routescan serves through its keyless Etherscan-compatible API. */
const ROUTESCAN_CHAINS = new Set([1, 56, 42161, 130, 143]);

async function routescanCall<T>(chain: Chain, params: Params, ttl: number): Promise<T> {
  if (!ROUTESCAN_CHAINS.has(chain.id)) throw new Error("no routescan");
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const r = await fetchJson<{ status: string; message: string; result: T }>(`https://api.routescan.io/v2/network/mainnet/evm/${chain.id}/etherscan/api?${qs}`, { ttl });
  return unwrap(r);
}

async function etherscanCall<T>(chain: Chain, params: Params, ttl: number): Promise<T> {
  const key = process.env.ETHERSCAN_API_KEY;
  if (!key || !chain.etherscan) throw new Error("no etherscan");
  const qs = new URLSearchParams(Object.entries({ chainid: chain.id, ...params, apikey: key }).map(([k, v]) => [k, String(v)]));
  const r = await fetchJson<{ status: string; message: string; result: T }>(`https://api.etherscan.io/v2/api?${qs}`, { ttl });
  return unwrap(r);
}

function unwrap<T>(r: { status: string; message: string; result: T }): T {
  if (r.status === "1") return r.result;
  // "No transactions found" is a valid empty answer.
  if (Array.isArray(r.result) || /no (transactions|records|token transfers)/i.test(r.message ?? "")) return (Array.isArray(r.result) ? r.result : []) as T;
  throw new Error(typeof r.result === "string" ? r.result : r.message || "explorer error");
}

/** Call an explorer action on whichever provider works for this chain. */
export async function explorer<T>(chain: Chain, params: Params, ttl = 300): Promise<T> {
  const errors: string[] = [];
  for (const call of [blockscoutCall, routescanCall, etherscanCall]) {
    try {
      return await call<T>(chain, params, ttl);
    } catch (e) {
      const msg = e instanceof HttpError ? `HTTP ${e.status}` : e instanceof Error ? e.message : String(e);
      if (!/^no (blockscout|etherscan|routescan)$/.test(msg)) errors.push(msg);
    }
  }
  throw new Error(errors.length ? `explorer failed on ${chain.name}: ${errors.join("; ")}` : `no explorer configured for ${chain.name}`);
}

export function hasExplorer(chain: Chain) {
  return Boolean(blockscoutUrl(chain) || ROUTESCAN_CHAINS.has(chain.id) || (process.env.ETHERSCAN_API_KEY && chain.etherscan));
}

export function txlist(chain: Chain, address: string, sort: "asc" | "desc", offset = 50) {
  return explorer<ExplorerTx[]>(chain, { module: "account", action: "txlist", address, sort, page: 1, offset, startblock: 0, endblock: 99999999 });
}

export function txlistInternal(chain: Chain, address: string, sort: "asc" | "desc", offset = 50) {
  return explorer<ExplorerTx[]>(chain, { module: "account", action: "txlistinternal", address, sort, page: 1, offset, startblock: 0, endblock: 99999999 });
}

export function tokenTransfers(chain: Chain, contract: string, opts: { address?: string; sort?: "asc" | "desc"; offset?: number; page?: number } = {}) {
  return explorer<ExplorerTokenTx[]>(chain, {
    module: "account",
    action: "tokentx",
    contractaddress: contract,
    ...(opts.address ? { address: opts.address } : {}),
    sort: opts.sort ?? "asc",
    page: opts.page ?? 1,
    offset: opts.offset ?? 100,
  });
}

export async function contractCreation(chain: Chain, contract: string): Promise<{ creator: string; txHash: string } | undefined> {
  const r = await explorer<{ contractCreator: string; txHash: string }[]>(chain, {
    module: "contract",
    action: "getcontractcreation",
    contractaddresses: contract,
  }, 86400);
  const row = r?.[0];
  return row ? { creator: row.contractCreator?.toLowerCase(), txHash: row.txHash } : undefined;
}

/** Blockscout v2 token holders (top 50). */
export async function blockscoutHolders(chain: Chain, token: string): Promise<{ address: string; value: string; isContract: boolean }[]> {
  const base = blockscoutUrl(chain);
  if (!base) throw new Error("no blockscout");
  const r = await fetchJson<{ items: { address: { hash: string; is_contract?: boolean }; value: string }[] }>(
    `${base}/api/v2/tokens/${token}/holders`,
    { ttl: 180 },
  );
  return (r.items ?? []).map((i) => ({ address: i.address.hash.toLowerCase(), value: i.value, isContract: Boolean(i.address.is_contract) }));
}

export async function blockscoutToken(chain: Chain, token: string): Promise<{ total_supply?: string; decimals?: string; holders?: string; holders_count?: string; name?: string; symbol?: string } | undefined> {
  const base = blockscoutUrl(chain);
  if (!base) return undefined;
  return fetchJson(`${base}/api/v2/tokens/${token}`, { ttl: 600 });
}
