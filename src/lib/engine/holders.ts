// Holder intelligence. Distribution, snipers and bundles, how each top holder got its tokens, fresh wallets,
// what the dev handed out, and linked-wallet clusters (shared funder, funded each other, passed tokens
// between them, bought in the same launch block).
import type { Chain } from "../chains";
import { pool } from "../http";
import { INFRA } from "../labels";
import { clankerFees, clankerHolders } from "../sources/clanker";
import type { ExplorerTokenTx } from "../sources/explorer";
import { blockscoutHolders, blockscoutToken } from "../sources/explorer";
import { hasHistory, tokenTransfers } from "../sources/history";
import { hasRpc, isContract, nonce, tokenBalance } from "../sources/rpc";
import type { Cluster, Holder, HolderAnalysis, LocalLists, TokenInfo } from "../types";
import { collapseRouters } from "./swaps";
import { classifyAddress, findFunder } from "./trace";

const SAMPLE = 25;
/** transfers read from the start of the token's life (3 Alchemy pages) */
const MAX_TRANSFERS = 5000;
/** blocks after launch that count as "launch window" for snipers */
const SNIPE_BLOCKS = 2;
/** blocks after launch scanned for same-block bundles */
const BUNDLE_BLOCKS = 5;
const CLANKER_SUPPLY = 1e9;

async function loadHolders(chain: Chain, token: TokenInfo): Promise<{ source: string; count?: number; holders: Holder[] }> {
  if (token.isClanker) {
    const r = await clankerHolders(token.address);
    if (r.holders?.length) {
      return {
        source: "Clanker",
        count: r.count,
        holders: r.holders.map((h) => ({ address: h.address.toLowerCase(), percent: h.percent, label: h.label, tags: [] })),
      };
    }
  }
  const [rows, info] = await Promise.all([blockscoutHolders(chain, token.address), blockscoutToken(chain, token.address)]);
  const supply = Number(info?.total_supply ?? 0);
  if (!rows.length || !supply) throw new Error("no holder data source for this token");
  return {
    source: "Blockscout",
    count: Number(info?.holders_count ?? info?.holders ?? 0) || undefined,
    holders: rows.map((r) => ({ address: r.address, percent: (Number(r.value) / supply) * 100, isContract: r.isContract, tags: [] })),
  };
}

const amountOf = (t: ExplorerTokenTx) => Number(t.value) / 10 ** Number(t.tokenDecimal || 18);

/** Clanker's list can leave out the dev's launch buy, so what the chain says about dev wallets wins. */
export function withDevBalances(holders: Holder[], percents: Map<string, number>): Holder[] {
  const out = holders.map((h) => (percents.has(h.address) ? { ...h, percent: percents.get(h.address)! } : h));
  const known = new Set(holders.map((h) => h.address));
  for (const [address, percent] of percents) if (!known.has(address) && percent > 0) out.push({ address, percent, tags: [] });
  return out.sort((a, b) => b.percent - a.percent);
}

/** Tiny union-find for clustering wallets. */
class Groups {
  private parent = new Map<string, string>();
  readonly why = new Map<string, Set<string>>();
  find(a: string): string {
    let p = this.parent.get(a) ?? a;
    if (p !== a) {
      p = this.find(p);
      this.parent.set(a, p);
    }
    return p;
  }
  link(a: string, b: string, reason: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
    const root = this.find(a);
    const set = this.why.get(root) ?? new Set();
    for (const r of [ra, rb]) for (const x of this.why.get(r) ?? []) set.add(x);
    set.add(reason);
    this.why.set(root, set);
  }
}

export async function analyzeHolders(
  chain: Chain,
  token: TokenInfo,
  devWallets: string[],
  lists: LocalLists,
  progress: (msg: string) => void,
  sink?: { transfers?: ExplorerTokenTx[]; isInfra?: (a: string) => boolean },
): Promise<HolderAnalysis> {
  const loaded = await loadHolders(chain, token);
  const { source, count } = loaded;
  const dev = new Set(devWallets.map((d) => d.toLowerCase()));
  const pool_ = token.poolAddress?.toLowerCase();
  const tokenAddr = token.address.toLowerCase();
  const supply = token.isClanker ? CLANKER_SUPPLY : undefined;
  const pctOf = (tokens: number) => (supply ? (tokens / supply) * 100 : undefined);
  const devPercents = new Map<string, number>();
  if (supply && hasRpc(chain)) {
    await pool([...dev].filter((a) => !INFRA.has(a)).slice(0, 12), 4, async (a) => {
      const n = await tokenBalance(chain, token.address, a).catch(() => undefined);
      if (n !== undefined) devPercents.set(a, (n / supply) * 100);
    });
  }
  const holders = withDevBalances(loaded.holders, devPercents);
  const byAddr = new Map(holders.map((h) => [h.address, h]));
  const held = (a: string) => byAddr.get(a)?.percent ?? 0;

  const isInfraAddr = (a: string) => INFRA.has(a) || a === pool_ || a === tokenAddr;
  const isInfra = (h: Holder) => isInfraAddr(h.address) || /pool|burn|locker|vault/i.test(h.label ?? "");

  for (const h of holders) {
    if (isInfra(h)) h.tags.push(h.label ? h.label.toLowerCase() : "infra");
    if (dev.has(h.address)) h.tags.push("dev");
  }

  // contracts among the biggest non-infra holders (lockers, vaults, multisigs are not people)
  const candidates = holders.filter((h) => !isInfra(h)).slice(0, SAMPLE);
  if (hasRpc(chain)) {
    await pool(candidates.filter((h) => h.isContract === undefined), 5, async (h) => {
      h.isContract = await isContract(chain, h.address);
    });
  }
  for (const h of candidates) if (h.isContract && !h.tags.includes("dev")) h.tags.push("contract");
  const people = holders.filter((h) => !isInfra(h) && !h.isContract).slice(0, SAMPLE);
  const peopleSet = new Set(people.map((h) => h.address));

  // ---------------------------------------------------------------- the token's transfer history
  let transfers: ExplorerTokenTx[] = [];
  if (hasHistory(chain)) {
    progress("reading the token's transfer history");
    transfers = await tokenTransfers(chain, token.address, { sort: "asc", limit: MAX_TRANSFERS, pages: 5 }).catch((e) => {
      progress(`transfer history failed: ${(e as Error).message}`);
      return [];
    });
  }
  const complete = transfers.length > 0 && transfers.length < MAX_TRANSFERS;
  transfers = collapseRouters(transfers, isInfraAddr);
  if (sink) {
    sink.transfers = transfers;
    sink.isInfra = isInfraAddr;
  }
  const deployBlock = transfers.length ? Math.min(...transfers.map((t) => Number(t.blockNumber))) : undefined;

  const early = new Set<string>();
  const boughtEarly = new Map<string, number>();
  const blockBuyers = new Map<number, Set<string>>();
  const firstIn = new Map<string, ExplorerTokenTx>();
  const devSent = new Map<string, number>();
  const passes: { from: string; to: string }[] = [];
  for (const t of transfers) {
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    const block = Number(t.blockNumber);
    if (!firstIn.has(to)) firstIn.set(to, t);
    if (isInfraAddr(from) && !isInfraAddr(to) && !dev.has(to) && deployBlock !== undefined) {
      if (block <= deployBlock + BUNDLE_BLOCKS) {
        const set = blockBuyers.get(block) ?? new Set();
        set.add(to);
        blockBuyers.set(block, set);
      }
      if (block <= deployBlock + SNIPE_BLOCKS) {
        early.add(to);
        boughtEarly.set(to, (boughtEarly.get(to) ?? 0) + amountOf(t));
      }
    }
    if (dev.has(from) && !isInfraAddr(to) && !dev.has(to)) devSent.set(to, (devSent.get(to) ?? 0) + amountOf(t));
    if (peopleSet.has(from) && peopleSet.has(to) && from !== to) passes.push({ from, to });
  }
  for (const h of holders) if (early.has(h.address)) h.tags.push("sniper");

  // bundles: 3+ different wallets buying in one block right after launch (2+ in the launch block itself)
  const bundleBlocks = [...blockBuyers.entries()]
    .filter(([b, s]) => s.size >= 3 || (b === deployBlock && s.size >= 2))
    .sort((a, b) => a[0] - b[0]);
  const bundleWallets = new Set(bundleBlocks.flatMap(([, s]) => [...s]));
  for (const a of bundleWallets) byAddr.get(a)?.tags.push("bundle");
  let bundleBought = 0;
  if (bundleWallets.size) {
    for (const t of transfers) {
      const b = Number(t.blockNumber);
      if (deployBlock === undefined || b > deployBlock + BUNDLE_BLOCKS) break;
      if (isInfraAddr(t.from.toLowerCase()) && bundleWallets.has(t.to.toLowerCase()) && bundleBlocks.some(([x]) => x === b)) bundleBought += amountOf(t);
    }
  }

  // how each top holder got its tokens (look it up per wallet if the history sample didn't reach it)
  progress(`checking how ${people.length} top holders got their tokens`);
  await pool(people, 4, async (h) => {
    let t = firstIn.get(h.address);
    if (!t && !complete && hasHistory(chain)) {
      const own = await tokenTransfers(chain, token.address, { address: h.address, sort: "asc", limit: 10 }).catch(() => []);
      t = own.find((x) => x.to.toLowerCase() === h.address);
    }
    if (!t) return;
    const from = t.from.toLowerCase();
    h.acquiredAt = new Date(Number(t.timeStamp) * 1000).toISOString();
    if (/^0x0{40}$/.test(from)) h.acquired = "mint";
    else if (isInfraAddr(from)) h.acquired = deployBlock !== undefined && Number(t.blockNumber) <= deployBlock + SNIPE_BLOCKS ? "launch" : "bought";
    else if (dev.has(from)) h.acquired = "dev";
    else {
      h.acquired = "transfer";
      h.acquiredFrom = from;
    }
  });

  // funders and wallet freshness
  progress(`tracing funders of ${people.length} top holders`);
  await pool(people, 4, async (h) => {
    const [f, n] = await Promise.all([findFunder(chain, h.address).catch(() => undefined), hasRpc(chain) ? nonce(chain, h.address).catch(() => undefined) : Promise.resolve(undefined)]);
    if (f) {
      h.funder = f.from;
      h.fundedAt = f.at;
    }
    h.txCount = n;
    const quickBuy = h.fundedAt && h.acquiredAt && Date.parse(h.acquiredAt) - Date.parse(h.fundedAt) < 24 * 3600_000 && Date.parse(h.acquiredAt) >= Date.parse(h.fundedAt);
    h.fresh = (n !== undefined && n <= 5) || Boolean(quickBuy && (n ?? 0) <= 20);
    if (h.fresh) h.tags.push("fresh");
  });

  // ---------------------------------------------------------------- clusters
  const g = new Groups();
  const byFunder = new Map<string, Holder[]>();
  for (const h of people) if (h.funder) byFunder.set(h.funder, [...(byFunder.get(h.funder) ?? []), h]);
  const devFunded = new Set<string>();
  const flaggedFunded = new Set<string>();
  const funderLabel = new Map<string, string | undefined>();
  for (const [funder, members] of byFunder) {
    const isDev = dev.has(funder);
    const flagged = lists.flagged.some((f) => f.toLowerCase() === funder);
    if (members.length < 2 && !isDev && !flagged && !peopleSet.has(funder)) continue;
    const cls = await classifyAddress(chain, funder, lists);
    if (cls.kind === "hub" || cls.kind === "bridge") continue; // a shared exchange withdrawal is not a link
    funderLabel.set(funder, isDev ? "DEV" : flagged ? "FLAGGED" : cls.label);
    for (const m of members) {
      if (isDev) {
        devFunded.add(m.address);
        m.tags.push("funded by dev");
      }
      if (flagged) {
        flaggedFunded.add(m.address);
        m.tags.push("funded by flagged");
      }
    }
    for (const m of members.slice(1)) g.link(members[0].address, m.address, `same funder ${short(funder)}`);
    if (peopleSet.has(funder)) for (const m of members) g.link(funder, m.address, "one holder funded another");
    if (members.length === 1 && (isDev || flagged)) g.link(members[0].address, members[0].address, isDev ? "funded by the dev" : "funded by a flagged wallet");
  }
  for (const p of passes) g.link(p.from, p.to, "passed tokens between them");
  for (const [, buyers] of bundleBlocks) {
    const inSample = [...buyers].filter((a) => peopleSet.has(a));
    for (const a of inSample.slice(1)) g.link(inSample[0], a, "bought in the same launch block");
  }

  const groups = new Map<string, Holder[]>();
  for (const h of people) {
    const r = g.find(h.address);
    if (!g.why.has(r)) continue;
    groups.set(r, [...(groups.get(r) ?? []), h]);
  }
  const clusters: Cluster[] = [];
  let cid = 1;
  for (const [root, members] of groups) {
    const reasons = [...(g.why.get(root) ?? [])];
    const anyDev = members.some((m) => devFunded.has(m.address));
    const anyFlag = members.some((m) => flaggedFunded.has(m.address));
    if (members.length < 2 && !anyDev && !anyFlag) continue;
    const funders = [...new Set(members.map((m) => m.funder).filter(Boolean))] as string[];
    const main = funders.find((f) => funderLabel.has(f)) ?? funders[0] ?? members[0].address;
    const c: Cluster = {
      id: cid++,
      funder: main,
      funderLabel: anyDev ? "DEV" : anyFlag ? "FLAGGED" : funderLabel.get(main),
      members: members.map((m) => m.address),
      percent: members.reduce((s, m) => s + m.percent, 0),
      reasons,
    };
    for (const m of members) m.cluster = c.id;
    clusters.push(c);
  }
  clusters.sort((a, b) => b.percent - a.percent);
  clusters.forEach((c, i) => {
    const old = c.id;
    c.id = i + 1;
    for (const m of people) if (m.cluster === old) m.cluster = -(i + 1);
  });
  for (const m of people) if (m.cluster !== undefined && m.cluster < 0) m.cluster = -m.cluster;

  // ---------------------------------------------------------------- totals
  const real = holders.filter((h) => !isInfra(h));
  const top10 = holders.slice(0, 10).reduce((s, h) => s + h.percent, 0);
  const top10Ex = real.filter((h) => !h.isContract).slice(0, 10).reduce((s, h) => s + h.percent, 0);
  const devPercent = holders.filter((h) => dev.has(h.address)).reduce((s, h) => s + h.percent, 0);
  const sniperHeld = [...early].reduce((s, a) => s + held(a), 0);
  const linked = new Set(clusters.flatMap((c) => c.members));
  const linkedPercent = holders.filter((h) => linked.has(h.address)).reduce((s, h) => s + h.percent, 0);
  const freshHolders = people.filter((h) => h.fresh);

  let sniperSoldShare: number | undefined;
  if (supply && boughtEarly.size) {
    const bought = [...boughtEarly.values()].reduce((a, b) => a + b, 0);
    const still = [...boughtEarly.keys()].reduce((a, w) => a + (held(w) / 100) * supply, 0);
    if (bought > 0) sniperSoldShare = Math.max(0, Math.min(100, (1 - still / bought) * 100));
  }

  let sniperCount: number | undefined;
  if (token.isClanker) {
    try {
      const fees = await clankerFees(token.address);
      sniperCount = fees.feeLogs?.counts?.sniperSwaps;
    } catch {
      /* optional */
    }
  }

  const devSentTotal = [...devSent.values()].reduce((a, b) => a + b, 0);
  return {
    source,
    holderCount: count ?? token.market.holders,
    top10Percent: top10,
    top10ExInfra: top10Ex,
    devPercent,
    largestPercent: Math.max(0, ...real.filter((h) => !h.isContract).map((h) => h.percent)),
    sniperCount,
    sniperHeldPercent: early.size ? sniperHeld : undefined,
    sniperSoldShare,
    earlyBuyers: [...early],
    clusters,
    linkedPercent,
    holders,
    transfersRead: transfers.length,
    historyComplete: complete,
    bundle: bundleBlocks.length
      ? {
          blocks: bundleBlocks.map(([block, s]) => ({ block, offset: deployBlock !== undefined ? block - deployBlock : 0, buyers: [...s] })),
          wallets: bundleWallets.size,
          boughtPercent: pctOf(bundleBought),
          heldPercent: [...bundleWallets].reduce((s, a) => s + held(a), 0),
        }
      : undefined,
    fresh: { count: freshHolders.length, sampled: people.length, percent: freshHolders.reduce((s, h) => s + h.percent, 0) },
    devDistribution: devSent.size
      ? {
          recipients: devSent.size,
          sentPercent: pctOf(devSentTotal),
          heldPercent: [...devSent.keys()].reduce((s, a) => s + held(a), 0),
          wallets: [...devSent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([address, tokens]) => ({ address, sentPercent: pctOf(tokens), heldPercent: held(address) })),
        }
      : undefined,
  };
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
