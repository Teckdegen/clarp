// Trader PnL: every swap in the token's on-chain transfer history, priced with GeckoTerminal candles,
// rolled up per wallet (realized + unrealized). The most profitable wallets are then traced: who funded
// them, and are they tied to the dev, a holder group, or each other.
import { ledger } from "./ledger";
import type { Chain } from "../chains";
import { pool } from "../http";
import type { ExplorerTokenTx } from "../sources/explorer";
import { ethPriceAt, geckoCandles, geckoPriceHistory, geckoTopPool } from "../sources/market";
import { tokenTransfers } from "../sources/history";
import { getReceipt, hasRpc, nonce, tokenMoves } from "../sources/rpc";
import type { DevTrade, Finding, HolderAnalysis, TraderAnalysis, TraderPnl } from "../types";
import { BURN } from "./dev";
import { collapseRouters } from "./swaps";
import { findFunder } from "./trace";

const TRACE_TOP = 12;
const SUPPLY = 1e9;

export type PriceAt = (unix: number) => number | undefined;

/** Nearest minute candle within 3 minutes, else the hour candle, else the nearest anything. */
export function priceLookup(minute: [number, number][], hour: [number, number][]): PriceAt {
  const near = (arr: [number, number][], t: number) => {
    if (!arr.length) return undefined;
    let lo = 0;
    let hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid][0] < t) lo = mid + 1;
      else hi = mid;
    }
    const a = arr[Math.max(0, lo - 1)];
    const b = arr[lo];
    return Math.abs(a[0] - t) <= Math.abs(b[0] - t) ? a : b;
  };
  return (t) => {
    const m = near(minute, t);
    if (m && Math.abs(m[0] - t) <= 180) return m[1];
    const h = near(hour, t - 1800);
    if (h && Math.abs(h[0] + 1800 - t) <= 3600) return h[1];
    return m?.[1] ?? h?.[1];
  };
}

interface Ctx {
  isInfra: (a: string) => boolean;
  dev: Set<string>;
  priceNow?: number;
  /** current balance by wallet (tokens), when known */
  balance?: (a: string) => number | undefined;
  snipers?: Set<string>;
  /** What the dev really paid at launch. The first minute's candle closes after the pump, so it can't price this one. */
  launchBuy?: { wallet: string; usd: number };
}

/** Pure: per-wallet PnL from transfers + a price function. */
export function computePnl(
  transfers: ExplorerTokenTx[],
  priceAt: PriceAt,
  ctx: Ctx,
): { wallets: TraderPnl[]; swaps: number; priced: number; devTrades: DevTrade[] } {
  const devTrades: DevTrade[] = [];
  const by = new Map<string, TraderPnl>();
  const net = new Map<string, number>();
  // What each wallet's tokens cost it. The cost travels with the tokens, so sending them out isn't a loss
  // and selling tokens another wallet paid for isn't free money.
  const bag = new Map<string, { qty: number; cost: number }>();
  const bagOf = (a: string) => bag.get(a) ?? bag.set(a, { qty: 0, cost: 0 }).get(a)!;
  const add = (a: string, qty: number, cost: number) => {
    const b = bagOf(a);
    b.qty += qty;
    b.cost += cost;
  };
  const take = (a: string, qty: number) => {
    const b = bagOf(a);
    const cost = b.qty > 0 ? b.cost * Math.min(1, qty / b.qty) : 0;
    b.qty = Math.max(0, b.qty - qty);
    b.cost -= cost;
    return cost;
  };
  const soldCost = new Map<string, number>();
  let launchBuy = ctx.launchBuy;
  const get = (a: string) => {
    let w = by.get(a);
    if (!w) {
      w = { address: a, buys: 0, sells: 0, boughtTokens: 0, soldTokens: 0, buyUsd: 0, sellUsd: 0, holdTokens: 0, holdUsd: 0, pnlUsd: 0, links: [] };
      by.set(a, w);
    }
    return w;
  };
  let swaps = 0;
  let priced = 0;
  const got = new Map<string, Map<string, number>>();
  for (const t of transfers) {
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    const amt = Number(t.value) / 10 ** Number(t.tokenDecimal || 18);
    if (!(amt > 0)) continue;
    net.set(to, (net.get(to) ?? 0) + amt);
    net.set(from, (net.get(from) ?? 0) - amt);
    const fi = ctx.isInfra(from) || /^0x0{40}$/.test(from);
    const ti = ctx.isInfra(to);
    if (!fi && !ti) {
      // wallet-to-wallet: tokens that arrive with no cost basis
      const w = get(to);
      w.receivedTokens = (w.receivedTokens ?? 0) + amt;
      const s = (got.get(to) ?? new Map<string, number>()).set(from, (got.get(to)?.get(from) ?? 0) + amt);
      got.set(to, s);
      add(to, amt, take(from, amt));
      continue;
    }
    if (fi && ti) continue;
    if (BURN.test(to)) {
      take(from, amt); // burned, not sold: nobody got paid
      continue;
    }
    const at = Number(t.timeStamp);
    const p = priceAt(at);
    swaps++;
    if (p !== undefined) priced++;
    const who = fi ? to : from;
    let usd = (p ?? 0) * amt;
    let launch = false;
    if (fi && launchBuy && who === launchBuy.wallet) {
      usd = launchBuy.usd;
      launch = true;
      launchBuy = undefined; // only the first buy is the launch buy
    }
    if (fi) add(who, amt, usd);
    else soldCost.set(who, (soldCost.get(who) ?? 0) + take(who, amt));
    if (ctx.dev.has(who)) devTrades.push({ at, kind: fi ? "buy" : "sell", usd, wallet: who, tokens: amt, hash: t.hash, ...(launch ? { launch } : {}) });
    if (fi) {
      const w = get(to);
      w.buys++;
      w.boughtTokens += amt;
      w.buyUsd += usd;
      if (!w.firstBuyAt) w.firstBuyAt = new Date(at * 1000).toISOString();
    } else {
      const w = get(from);
      w.sells++;
      w.soldTokens += amt;
      w.sellUsd += usd;
      w.lastSellAt = new Date(at * 1000).toISOString();
    }
  }
  for (const w of by.values()) {
    w.holdTokens = Math.max(0, ctx.balance?.(w.address) ?? net.get(w.address) ?? 0);
    w.holdUsd = w.holdTokens * (ctx.priceNow ?? 0);
    // tokens we know left but didn't see sold (cut-off history) count as neither profit nor loss
    const b = bagOf(w.address);
    const heldCost = b.qty > 0 ? b.cost * Math.min(1, w.holdTokens / b.qty) : 0;
    w.realizedUsd = w.sellUsd - (soldCost.get(w.address) ?? 0);
    w.pnlUsd = w.realizedUsd + w.holdUsd - heldCost;
    w.roi = w.buyUsd > 0 ? w.pnlUsd / w.buyUsd : undefined;
    const senders = got.get(w.address);
    if (senders) w.receivedFrom = [...senders.entries()].sort((a, b) => b[1] - a[1])[0][0];
    if (ctx.dev.has(w.address)) w.role = "dev";
    else if (ctx.snipers?.has(w.address)) w.role = "sniper";
  }
  return { wallets: [...by.values()], swaps, priced, devTrades };
}

/** Can normal people sell? Wallets that bought, minus the dev's side, and how many of them got out. */
export function exitsOf(traders: Pick<TraderPnl, "role" | "buys" | "sells">[]): { buyers: number; sellers: number } {
  const normal = traders.filter((w) => w.buys > 0 && w.role !== "dev" && w.role !== "linked");
  return { buyers: normal.length, sellers: normal.filter((w) => w.sells > 0).length };
}

/**
 * What the dev's side made. Money taken out by selling counts even when the bag they kept is under water:
 * a paper loss on unsold tokens doesn't give buyers their money back.
 */
export function insiderProfitOf(traders: Pick<TraderPnl, "role" | "pnlUsd" | "realizedUsd">[]): number {
  const made = (w: Pick<TraderPnl, "pnlUsd" | "realizedUsd">) => Math.max(w.pnlUsd, w.realizedUsd ?? w.pnlUsd);
  // the dev's own wallets are one pocket; a tied wallet's loss doesn't cancel what the dev made
  const dev = traders.filter((w) => w.role === "dev").reduce((a, w) => a + made(w), 0);
  return Math.max(0, dev) + traders.filter((w) => w.role === "linked").reduce((a, w) => a + Math.max(0, made(w)), 0);
}

const LATE_TXS = 60;

/** Busy tokens are read from launch up to a cap. The dev's own trades after that point still count, so fetch them. */
export async function lateDevTrades(chain: Chain, token: string, dev: string[], seen: ExplorerTokenTx[], isInfra: (a: string) => boolean): Promise<ExplorerTokenTx[]> {
  if (!hasRpc(chain)) return [];
  const lastBlock = Number(seen[seen.length - 1].blockNumber);
  const lists = await pool(dev.slice(0, 3), 3, (w) => tokenTransfers(chain, token, { address: w, sort: "asc", limit: 1000 }));
  const byHash = new Map<string, ExplorerTokenTx>();
  for (const t of lists.flatMap((l) => l ?? [])) if (Number(t.blockNumber) > lastBlock) byHash.set(t.hash, t);
  const txs = [...byHash.values()].sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber)).slice(0, LATE_TXS);
  // the whole transaction, so a sale through a router isn't mistaken for a plain transfer
  const full = await pool(txs, 5, async (t) => {
    const receipt = await getReceipt(chain, t.hash);
    return receipt ? tokenMoves(receipt, token).map((m) => ({ ...t, ...m })) : [];
  });
  return collapseRouters(full.flatMap((x) => x ?? []), isInfra);
}

export async function gatherTraders(
  chain: Chain,
  token: { address: string; deployedAt?: string; priceUsd?: number; poolAddress?: string },
  transfers: ExplorerTokenTx[],
  complete: boolean,
  ctx: { isInfra: (a: string) => boolean; dev: string[]; holders?: HolderAnalysis; devFunders: string[]; launchBuy?: { eth: number; recipient?: string } },
  progress: (m: string) => void,
): Promise<TraderAnalysis | undefined> {
  if (!transfers.length) return undefined;
  // a busy GeckoTerminal shouldn't cost us the whole section: we already know the token's pool from Clanker
  const top: { address: string; createdAt?: string } | undefined = (await geckoTopPool(chain, token.address)) ?? (token.poolAddress ? { address: token.poolAddress } : undefined);
  if (!top) return undefined;
  progress("pricing every swap");
  const launchAt = Number(transfers[0].timeStamp);
  const [history, chart, eth, late] = await Promise.all([
    geckoPriceHistory(chain, top.address, token.address, top.createdAt ?? token.deployedAt),
    geckoCandles(chain, top.address, token.address, top.createdAt ?? token.deployedAt),
    ctx.launchBuy?.eth && ctx.launchBuy.recipient ? ethPriceAt(launchAt) : undefined,
    complete ? [] : lateDevTrades(chain, token.address, ctx.dev, transfers, ctx.isInfra).catch(() => []),
  ]);
  const { minute } = history;
  // the chart's candles are the same prices, coarser: use them if the detailed ones didn't load
  const hour = minute.length || history.hour.length ? history.hour : chart.candles.map((c) => [c.t, c.c] as [number, number]);
  if (!minute.length && !hour.length) return undefined;
  const dev = new Set(ctx.dev.map((d) => d.toLowerCase()));
  const pctOf = new Map((ctx.holders?.holders ?? []).map((h) => [h.address, h.percent]));
  const priceNow = token.priceUsd ?? minute.at(-1)?.[1] ?? hour.at(-1)?.[1];
  const { wallets, swaps, priced, devTrades } = computePnl([...transfers, ...late], priceLookup(minute, hour), {
    isInfra: ctx.isInfra,
    dev,
    priceNow,
    snipers: new Set(ctx.holders?.earlyBuyers ?? []),
    launchBuy: eth && ctx.launchBuy?.recipient ? { wallet: ctx.launchBuy.recipient.toLowerCase(), usd: ctx.launchBuy.eth * eth } : undefined,
    // full history → balances from transfers; otherwise trust the holder list where we have it
    balance: complete ? undefined : (a) => (pctOf.has(a) ? ((pctOf.get(a) ?? 0) / 100) * SUPPLY : undefined),
  });

  const traders = wallets.filter((w) => w.buys + w.sells > 0);
  traders.sort((a, b) => b.pnlUsd - a.pnlUsd);
  const winners = traders.filter((w) => w.pnlUsd > 0);
  const traced = winners.slice(0, TRACE_TOP);

  // trace the winners
  progress(`tracing the ${traced.length} most profitable traders`);
  await pool(traced, 4, async (w) => {
    const [f, n] = await Promise.all([findFunder(chain, w.address).catch(() => undefined), hasRpc(chain) ? nonce(chain, w.address).catch(() => undefined) : Promise.resolve(undefined)]);
    w.funder = f?.from;
    w.fundedAt = f?.at;
    w.txCount = n;
  });

  // links
  const clusterOf = new Map<string, number>();
  const clusterFunder = new Map<string, number>();
  for (const c of ctx.holders?.clusters ?? []) {
    for (const m of c.members) clusterOf.set(m, c.id);
    clusterFunder.set(c.funder, c.id);
  }
  const holderFunder = new Map((ctx.holders?.holders ?? []).filter((h) => h.funder).map((h) => [h.funder as string, h.address]));
  const devFunders = new Set(ctx.devFunders.map((a) => a.toLowerCase()));
  const byFunder = new Map<string, TraderPnl[]>();
  for (const w of traced) if (w.funder) byFunder.set(w.funder, [...(byFunder.get(w.funder) ?? []), w]);
  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  for (const w of traced) {
    const l: string[] = [];
    if (w.funder && dev.has(w.funder)) l.push("funded by the dev");
    if (w.receivedFrom && dev.has(w.receivedFrom)) l.push("got tokens straight from the dev");
    else if (w.receivedTokens && w.receivedTokens > w.boughtTokens * 0.5 && w.receivedFrom) l.push(`sold tokens it got from ${short(w.receivedFrom)}, not from buying`);
    if (w.funder && devFunders.has(w.funder)) l.push("same funder as the dev");
    if (clusterOf.has(w.address)) l.push(`in holder group ${clusterOf.get(w.address)}`);
    else if (w.funder && clusterFunder.has(w.funder)) l.push(`same funder as holder group ${clusterFunder.get(w.funder)}`);
    else if (w.funder && holderFunder.has(w.funder) && holderFunder.get(w.funder) !== w.address) l.push(`same funder as holder ${short(holderFunder.get(w.funder) as string)}`);
    const sameSource = w.receivedFrom ? traced.filter((x) => x !== w && x.receivedFrom === w.receivedFrom).length : 0;
    if (sameSource) l.push(`same token source as ${sameSource} other top trader${sameSource > 1 ? "s" : ""}`);
    const twins = w.funder ? (byFunder.get(w.funder) ?? []).filter((x) => x !== w) : [];
    if (twins.length) l.push(`same funder as ${twins.length} other top trader${twins.length > 1 ? "s" : ""}`);
    if (w.funder && w.fundedAt && w.firstBuyAt && Date.parse(w.firstBuyAt) - Date.parse(w.fundedAt) < 6 * 3600_000 && Date.parse(w.firstBuyAt) >= Date.parse(w.fundedAt) && (w.txCount ?? 99) <= 10)
      l.push("fresh wallet funded just before buying");
    w.links = l;
    if (!w.role && l.some((x) => /dev|holder group/.test(x))) w.role = "linked";
  }

  // split-and-dump: one wallet hands tokens to several wallets that sell them
  const bySource = new Map<string, TraderPnl[]>();
  for (const w of traders) if (w.receivedFrom && (w.receivedTokens ?? 0) > w.boughtTokens && w.sells > 0) bySource.set(w.receivedFrom, [...(bySource.get(w.receivedFrom) ?? []), w]);
  const distributors = [...bySource.entries()]
    .filter(([, r]) => r.length >= 3)
    .map(([address, r]) => ({ address, recipients: r.length, soldUsd: r.reduce((a, w) => a + w.sellUsd, 0), isDev: dev.has(address), members: [...r].sort((a, b) => b.sellUsd - a.sellUsd).slice(0, 30).map((w) => w.address) }))
    .sort((a, b) => b.soldUsd - a.soldUsd);
  const distSet = new Set(distributors.map((d) => d.address));
  for (const w of traders) if (w.receivedFrom && distSet.has(w.receivedFrom) && !w.role) w.role = "split";

  const insiders = traders.filter((w) => w.role === "dev" || w.role === "linked");
  const sum = (xs: TraderPnl[], k: "pnlUsd" | "sellUsd" | "buyUsd") => xs.reduce((a, w) => a + w[k], 0);
  return {
    pool: top.address,
    swaps,
    pricedShare: swaps ? (priced / swaps) * 100 : 0,
    complete,
    wallets: traders.length,
    profitable: winners.length,
    losing: traders.filter((w) => w.pnlUsd < 0).length,
    totalProfit: sum(winners, "pnlUsd"),
    totalLoss: -sum(traders.filter((w) => w.pnlUsd < 0), "pnlUsd"),
    top10Share: (() => {
      const all = sum(winners, "pnlUsd");
      return all > 0 ? (sum(winners.slice(0, 10), "pnlUsd") / all) * 100 : 0;
    })(),
    exits: exitsOf(traders),
    insiderProfit: insiderProfitOf(traders),
    devProfit: insiderProfitOf(traders.filter((w) => w.role === "dev")),
    devSold: sum(traders.filter((w) => w.role === "dev"), "sellUsd"),
    insiderCashedOut: sum(insiders, "sellUsd") - sum(insiders, "buyUsd"),
    linkedWinners: traced.filter((w) => w.links.some((x) => /dev|holder|top trader|same token source/.test(x))).length,
    sniperProfit: sum(traders.filter((w) => w.role === "sniper"), "pnlUsd"),
    top: traced,
    distributors: distributors.slice(0, 8),
    // fall back to the close prices already fetched for PnL if the candle call was rate limited
    chart: chart.candles.length
      ? chart
      : (minute.length >= 10 ? minute : hour).length >= 2
        ? { frame: minute.length >= 10 ? "1m" : "1h", candles: (minute.length >= 10 ? minute : hour).map(([t, c]) => ({ t, o: c, h: c, l: c, c, v: 0 })) }
        : undefined,
    devTrades: devTrades.slice(0, 200),
    biggestLosers: traders
      .filter((w) => w.pnlUsd < 0)
      .slice(-5)
      .reverse(),
  };
}

const usd = (n: number) => `$${Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(Math.abs(n) >= 10_000 ? 0 : 1)}K` : Math.round(n)}`;

export function scoreTraders(t: TraderAnalysis | undefined): { holderDelta: number; devDelta: number; findings: Finding[] } {
  let holderDelta = 0;
  let devDelta = 0;
  const f = ledger(() => holderDelta + devDelta);
  if (!t || t.pricedShare < 50 || t.swaps < 10) return { holderDelta, devDelta, findings: f };
  const devWin = t.devProfit ?? 0;
  if (t.insiderProfit >= 1000 && t.insiderCashedOut >= 500) {
    devDelta -= t.insiderProfit >= 10_000 ? 20 : 12;
    f.push({ severity: "red", area: "dev", text: `Dev and wallets tied to it made ${usd(t.insiderProfit)} trading this token${devWin > 0 ? ` (dev alone ${usd(devWin)})` : ""}` });
  } else if (t.insiderProfit >= 200) {
    devDelta -= 5;
    f.push({ severity: "yellow", area: "dev", text: `Dev-linked wallets are up ${usd(t.insiderProfit)} on this token` });
  }
  for (const d of (t.distributors ?? []).slice(0, 2)) {
    const bad = d.isDev || d.soldUsd >= 1000;
    if (bad) holderDelta -= d.isDev ? 15 : 10;
    f.push({
      severity: bad ? "red" : "yellow",
      area: "holders",
      text: `Split or airdrop dump: ${d.isDev ? "the dev" : `${d.address.slice(0, 6)}…${d.address.slice(-4)}`} sent tokens to ${d.recipients} wallets that then sold ${usd(d.soldUsd)}`,
    });
  }
  if (t.exits && t.exits.buyers >= 30 && t.exits.sellers === 0) {
    holderDelta -= 30;
    f.push({ severity: "red", area: "contract", text: `${t.exits.buyers} normal wallets bought and none has sold: you may not be able to get out` });
  }
  const linked = t.linkedWinners;
  if (linked >= 3) {
    holderDelta -= 12;
    f.push({ severity: "red", area: "holders", text: `${linked} of the ${t.top.length} most profitable traders are linked to the dev, holder groups or each other` });
  } else if (linked >= 1) {
    f.push({ severity: "yellow", area: "holders", text: `${linked} of the most profitable traders ${linked === 1 ? "is" : "are"} linked to the dev, a holder group or another top trader` });
  }
  if (t.top10Share >= 80 && t.totalProfit >= 2000) f.push({ severity: "info", area: "market", text: `10 wallets took ${Math.round(t.top10Share)}% of all profit (${usd(t.totalProfit)})` });
  if (t.sniperProfit >= 1000) f.push({ severity: "info", area: "holders", text: `Launch snipers are up ${usd(t.sniperProfit)} combined` });
  if (t.losing > 0 && t.profitable > 0) f.push({ severity: "info", area: "market", text: `${t.profitable} wallets in profit, ${t.losing} at a loss (${usd(t.totalLoss)} lost)` });
  return { holderDelta, devDelta, findings: f };
}
