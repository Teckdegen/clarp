// Clanker public API (https://www.clanker.world/api). No key needed.
// Field names confirmed against live responses on 2026-12-18.
import { fetchJson } from "../http";

const BASE = "https://www.clanker.world/api";

export interface ClankerMarket {
  marketCap?: number;
  priceChangePercent1h?: number;
  priceChangePercent24h?: number;
  priceUsd?: number;
  volume24h?: number;
  liquidityUsd?: number;
  holders?: number;
}

export interface ClankerToken {
  id: number;
  admin?: string;
  msg_sender?: string;
  tx_hash?: string;
  contract_address: string;
  name: string;
  symbol: string;
  description?: string;
  socialLinks?: { name?: string; url?: string; platform?: string }[];
  img_url?: string;
  pool_address?: string;
  type?: string;
  pair?: string;
  chain_id: number;
  metadata?: {
    description?: string;
    socialMediaUrls?: { url: string; platform: string }[];
    auditUrls?: string[];
  };
  deployed_at?: string;
  created_at?: string;
  factory_address?: string;
  warnings?: string[];
  tags?: { champagne?: boolean; verified?: boolean; knownInterfaceDeployer?: boolean };
  priceUsd?: number;
  extensions?: {
    devBuy?: { recipient?: string; amountEth?: string; amount?: string };
    fees?: { recipients?: { recipient?: string; admin?: string; bps?: number }[] };
    tax?: ClankerTax;
    [k: string]: unknown;
  };
  social_context?: { interface?: string; platform?: string; id?: string };
  requestor_fid?: number;
  related?: {
    market?: ClankerMarket;
    user?: { fid?: number; username?: string; display_name?: string; pfp_url?: string; verified_addresses?: string[] | { eth_addresses?: string[] } };
  };
}

/** v5 ("clanker_tax") launch config. Rates are in millionths (1_000_000 = 1%); split shares out of 100_000_000. */
export interface ClankerTax {
  fees?: { buyTaxRate?: number; sellTaxRate?: number; recipients?: { bps: number; admin?: string; recipient: string; isCreator?: boolean }[] };
  split?: { burnAllocationShare?: number; creatorAllocationShare?: number; dividendAllocationShare?: number; integratorAllocationShare?: number };
  launchBuy?: { amountIn?: string; amountOut?: string; recipient?: string };
  antiSnipeEnabled?: boolean;
  admittedPolicy?: { antiSnipeConfiguration?: { windowSeconds?: number; startTotalFeeRate?: number } };
  originalCreator?: string;
  creatorFeeRecipient?: string;
  integratorFeeRecipient?: string;
  dividendsEnabled?: boolean;
  metadataEditable?: boolean;
  caller?: string;
  hook?: string;
}

export function isV5(t: ClankerToken): boolean {
  return t.type === "clanker_tax" || Boolean(t.extensions?.tax);
}

export async function clankerTokenByAddress(address: string): Promise<ClankerToken | undefined> {
  const r = await fetchJson<{ data: ClankerToken[] }>(`${BASE}/tokens?q=${address}`, { ttl: 120 });
  return r.data?.find((t) => t.contract_address?.toLowerCase() === address.toLowerCase());
}

/** Search by name or ticker (fuzzy, 20 a page). Newest first unless sorted by market cap. */
export async function clankerSearch(q: string, sortBy?: "market-cap" | "tx-h24", limit = 20): Promise<{ tokens: ClankerToken[]; total: number }> {
  const url = `${BASE}/tokens?q=${encodeURIComponent(q)}&limit=${limit}${sortBy ? `&sortBy=${sortBy}` : ""}`;
  const r = await fetchJson<{ data?: ClankerToken[]; total?: number }>(url, { ttl: 300 });
  return { tokens: r.data ?? [], total: Number(r.total ?? r.data?.length ?? 0) };
}

export interface ClankerHolders {
  status?: string;
  count?: number;
  top10Percent?: number;
  holders: { address: string; amount: number; percent: number; label: string | null }[];
}

export async function clankerHolders(address: string): Promise<ClankerHolders> {
  return fetchJson<ClankerHolders>(`${BASE}/tokens/${address}/holders`, { ttl: 120 });
}

export interface ClankerFees {
  feeLogs?: {
    swaps?: { txHash: string; blockNumber: number; timestamp: number; elapsed: number; isSniper: boolean; type: string }[];
    counts?: { totalSwaps?: number; sniperSwaps?: number };
    deployBlock?: number;
    deployTimestamp?: number;
    sniperWindowSeconds?: number;
  };
  claimed?: { byRecipient?: Record<string, string> };
}

export async function clankerFees(address: string): Promise<ClankerFees> {
  return fetchJson<ClankerFees>(`${BASE}/tokens/${address}/fees`, { ttl: 300 });
}

/** Every Clanker token a wallet deployed or admins (cursor paginated). */
export async function clankerDeployedBy(wallet: string, maxPages = 6): Promise<{ tokens: ClankerToken[]; total: number }> {
  const tokens: ClankerToken[] = [];
  let cursor: string | undefined;
  let total = 0;
  for (let page = 0; page < maxPages; page++) {
    const url = `${BASE}/tokens/fetch-deployed-by-address?address=${wallet}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const r = await fetchJson<{ data: ClankerToken[]; total?: number; cursor?: string }>(url, { ttl: 600 });
    tokens.push(...(r.data ?? []));
    total = Math.max(total, r.total ?? 0, tokens.length);
    if (!r.cursor || !r.data?.length) break;
    cursor = r.cursor;
  }
  return { tokens, total };
}

export function clankerVersion(type?: string): string {
  if (!type) return "Clanker";
  const t = type.toLowerCase();
  if (t.includes("tax")) return "Clanker v5";
  const m = t.match(/v(\d+)(?:_(\d+))?/);
  if (m) return `Clanker v${m[1]}${m[2] ? "." + m[2] : ""}`;
  return "Clanker";
}

/** The wallets that count as "the dev" for a Clanker token, with their role. */
export function clankerDevWallets(t: ClankerToken): { address: string; role: string }[] {
  const out: { address: string; role: string }[] = [];
  const add = (a: string | undefined, role: string) => {
    if (!a || !/^0x[0-9a-fA-F]{40}$/.test(a) || /^0x0{40}$/.test(a)) return;
    const lower = a.toLowerCase();
    const existing = out.find((w) => w.address === lower);
    if (existing) {
      if (!existing.role.includes(role)) existing.role += ` · ${role}`;
    } else out.push({ address: lower, role });
  };
  add(t.admin, "admin");
  if (!t.tags?.knownInterfaceDeployer) add(t.msg_sender, "deployer");
  add(t.extensions?.tax?.originalCreator, "creator");
  add(t.extensions?.tax?.creatorFeeRecipient, "fee recipient");
  for (const r of t.extensions?.fees?.recipients ?? []) add(r.recipient, "fee recipient");
  add(t.extensions?.devBuy?.recipient, "dev buy");
  return out;
}

export function clankerLinks(t: ClankerToken): { type: string; url: string }[] {
  const links: { type: string; url: string }[] = [];
  for (const s of t.metadata?.socialMediaUrls ?? []) if (s.url) links.push({ type: s.platform, url: s.url });
  for (const s of t.socialLinks ?? []) if (s.url) links.push({ type: s.platform ?? s.name ?? "link", url: s.url });
  return links;
}
