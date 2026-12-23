// Funder networks: for each wallet in the dev's funding trail, who ELSE did it fund?
// Cross-checks those wallets against this token's holders and snipers, the local flagged list,
// and each wallet's own Clanker launch record (to find other ruggers).
import { ledger } from "./ledger";
import { within } from "./step";
import { chainByKey } from "../chains";
import { pool } from "../http";
import { BRIDGES, HUBS, INFRA } from "../labels";
import { hasHistory, outgoingTransfers, paymentsFrom } from "../sources/history";
import { indexStatus, launchesOf, warmIndex } from "../sources/deployers";
import type { Finding, FundedLauncher, FundedWallet, FunderNetwork, FundingTrace, HolderAnalysis, LocalLists, TraceNode } from "../types";
import { isSerialRugger } from "./classify";
import { quickClankerRecord } from "./launches";

const MAX_CHECK = 40;
/** payments read per funder when looking for other token creators (works on exchange-sized wallets) */
const MAX_PAYMENTS = 10_000;
/** creators whose full Clanker record we fetch */
const MAX_LAUNCHER_RECORDS = 30;

/**
 * Other token creators this funder paid. Reads up to 10k of the funder's most recent payments and matches
 * the recipients against the local index of recent Clanker launchers: no per-wallet lookups, so a funder
 * with millions of transactions is fine.
 */
export async function fundedLaunchers(hop: TraceNode, dev: Set<string>): Promise<{ launchers: FundedLauncher[]; scan: FunderNetwork["launcherScan"] } | undefined> {
  const chain = chainByKey(hop.chain);
  if (!chain || !hasHistory(chain)) return undefined;
  warmIndex();
  const [pay, idx] = await Promise.all([paymentsFrom(chain, hop.address, MAX_PAYMENTS), indexStatus()]);
  const found: FundedLauncher[] = [];
  for (const [to, p] of pay.to) {
    const l = await launchesOf(to);
    const isDev = dev.has(to);
    if (!l && !isDev) continue;
    found.push({
      address: to,
      value: p.value,
      at: p.at,
      hash: p.hash,
      isDev,
      recent: (l ?? []).slice(0, 6).map((t) => ({ address: t.a, symbol: t.s, chainId: t.c, at: new Date(t.t * 1000).toISOString() })),
    });
  }
  // the dev's own row only matters if it launched; keep it for context
  const others = found.filter((f) => !f.isDev);
  others.sort((a, b) => b.recent.length - a.recent.length || b.value - a.value);
  await pool(others.slice(0, MAX_LAUNCHER_RECORDS), 4, async (w) => {
    const rec = await quickClankerRecord(w.address).catch(() => undefined);
    if (rec) {
      w.launches = rec.launches;
      w.rugs = rec.rugs;
      w.analysed = rec.analysed;
    }
  });
  others.sort((a, b) => (b.rugs ?? 0) - (a.rugs ?? 0) || (b.launches ?? b.recent.length) - (a.launches ?? a.recent.length));
  const devRow = found.filter((f) => f.isDev);
  return {
    launchers: [...others, ...devRow],
    scan: {
      payments: pay.read,
      paymentsSince: pay.since,
      capped: pay.capped,
      indexTokens: idx.tokens,
      indexSince: idx.since,
      indexComplete: idx.complete,
      creators: others.length,
      tokens: others.reduce((a, w) => a + (w.launches ?? w.recent.length), 0),
      rugs: others.reduce((a, w) => a + (w.rugs ?? 0), 0),
    },
  };
}

export async function funderNetworks(
  trace: FundingTrace,
  ctx: { holders?: HolderAnalysis; devWallets: string[]; lists: LocalLists },
  opts: { maxHops?: number; onNetwork?: (n: FunderNetwork) => void } = {},
): Promise<FunderNetwork[]> {
  const hops = trace.nodes.filter((n) => n.depth > 0 && n.depth <= (opts.maxHops ?? 2) && n.kind !== "mixer");
  const holderPct = new Map((ctx.holders?.holders ?? []).filter((h) => !h.tags.some((t) => t === "pool" || t === "burn" || t === "infra")).map((h) => [h.address, h.percent]));
  const snipers = new Set(ctx.holders?.earlyBuyers ?? []);
  const dev = new Set(ctx.devWallets.map((w) => w.toLowerCase()));
  const flagged = new Set(ctx.lists.flagged.map((f) => f.toLowerCase()));
  const trail = new Set(trace.nodes.map((n) => n.address));
  const out: FunderNetwork[] = [];

  for (const hop of hops) {
    const chain = chainByKey(hop.chain);
    if (!chain || !hasHistory(chain)) continue;
    const priv = hop.kind === "eoa" || hop.kind === "unknown";
    // an exchange-sized funder is only context and never moves the score: don't let it hold the scan up
    const look = fundedLaunchers(hop, dev);
    const sibs = await (priv ? look : within(look, 25_000)).catch(() => undefined);
    const flows = priv ? await outgoingTransfers(chain, hop.address, 300).catch(() => []) : [];
    // one row per recipient, summing what it received
    const byTo = new Map<string, FundedWallet>();
    for (const f of flows) {
      if (INFRA.has(f.to) || BRIDGES[f.to] || HUBS[f.to] || (trail.has(f.to) && !dev.has(f.to))) continue;
      const w = byTo.get(f.to);
      if (w) w.value += f.value;
      else byTo.set(f.to, { address: f.to, value: f.value, hash: f.hash, at: f.at, isDev: dev.has(f.to), isSniper: snipers.has(f.to), holdsPercent: holderPct.get(f.to), isRugger: false, flags: [] });
    }
    const all = [...byTo.values()];
    // check the most interesting recipients first: dev / holders / snipers, then by size
    all.sort((a, b) => rank(b) - rank(a) || b.value - a.value);
    const toCheck = all.slice(0, MAX_CHECK);
    await pool(toCheck, 4, async (w) => {
      if (flagged.has(w.address)) w.flags.push("in your flagged list");
      const rec = await quickClankerRecord(w.address).catch(() => undefined);
      if (rec && rec.launches > 0) {
        w.launches = rec.launches;
        w.rugs = rec.rugs;
        if (isSerialRugger({ analysed: rec.analysed, rugged: 0, dead: rec.rugs })) w.flags.push(`serial launcher: ${rec.rugs}/${rec.analysed} dead or rugged`);
      }
      w.isRugger = w.flags.length > 0;
    });
    toCheck.sort((a, b) => rank(b) - rank(a) || b.value - a.value);
    const others = toCheck.filter((w) => !w.isDev);
    const holders = others.filter((w) => (w.holdsPercent ?? 0) > 0);
    const net: FunderNetwork = {
      funder: hop.address,
      chain: hop.chain,
      depth: hop.depth,
      label: hop.label,
      totalFunded: all.length,
      checked: toCheck.length,
      wallets: toCheck,
      ruggers: others.filter((w) => w.isRugger).length,
      holders: holders.length,
      holdersPercent: holders.reduce((s, w) => s + (w.holdsPercent ?? 0), 0),
      snipers: others.filter((w) => w.isSniper).length,
      kind: hop.kind,
      launchers: sibs?.launchers,
      launcherScan: sibs?.scan,
    };
    // a creator found by the launcher match is a rugger too
    for (const l of sibs?.launchers ?? []) {
      if (l.isDev || !l.analysed || !isSerialRugger({ analysed: l.analysed, rugged: 0, dead: l.rugs ?? 0 })) continue;
      const row = toCheck.find((w) => w.address === l.address);
      if (row && !row.isRugger) {
        row.isRugger = true;
        row.flags.push(`serial launcher: ${l.rugs}/${l.analysed} dead or rugged`);
      }
    }
    net.ruggers = others.filter((w) => w.isRugger).length;
    out.push(net);
    opts.onNetwork?.(net);
  }
  return out;
}

function rank(w: FundedWallet) {
  return (w.isRugger ? 8 : 0) + (w.isSniper ? 4 : 0) + ((w.holdsPercent ?? 0) > 0 ? 4 : 0) + (w.isDev ? 2 : 0) + ((w.launches ?? 0) > 0 ? 1 : 0);
}

/** Findings + score deltas from the funder networks. */
export function scoreNetworks(nets: FunderNetwork[] | undefined): { devDelta: number; holderDelta: number; findings: Finding[] } {
  let holderDelta = 0;
  let devDelta = 0;
  const f = ledger(() => holderDelta + devDelta);
  for (const n of nets ?? []) {
    const who = n.depth === 1 ? "The dev's funder" : `The hop-${n.depth} funder`;
    const href = `/address/${n.chain}/${n.funder}`;
    if (n.ruggers > 0) {
      devDelta -= n.depth === 1 ? 20 : 10;
      f.push({ severity: "red", area: "dev", text: `${who} also funded ${n.ruggers} rugger wallet${n.ruggers > 1 ? "s" : ""}`, href });
    }
    if (n.holders > 0) {
      const p = n.holdersPercent;
      holderDelta -= p >= 10 ? 25 : p >= 3 ? 12 : 5;
      f.push({ severity: p >= 3 ? "red" : "yellow", area: "holders", text: `${n.holders} holder${n.holders > 1 ? "s" : ""} (${p.toFixed(1)}% of supply) got money from the same wallet as the dev`, href });
    }
    if (n.snipers > 0) {
      holderDelta -= 10;
      f.push({ severity: "red", area: "holders", text: `${n.snipers} sniper${n.snipers > 1 ? "s" : ""} of this token ${n.snipers > 1 ? "were" : "was"} funded by the dev's funding source`, href });
    }
    const ls = n.launcherScan;
    if (ls && ls.creators > 0) {
      const name = n.label ?? (n.depth === 1 ? "The dev's funder" : `The hop-${n.depth} funder`);
      const priv = !n.kind || n.kind === "eoa" || n.kind === "unknown";
      const text = `${priv ? who : name} also funded ${ls.creators} other token creator${ls.creators > 1 ? "s" : ""}: ${ls.tokens} token${ls.tokens === 1 ? "" : "s"}, ${ls.rugs} dead or rugged`;
      if (!priv) f.push({ severity: "info", area: "dev", text: `${text} (an exchange or service funds many people, so this is context only)`, href });
      else if (ls.rugs >= 3) {
        devDelta -= n.depth === 1 ? 20 : 10;
        f.push({ severity: "red", area: "dev", text, href });
      } else if (ls.rugs >= 1 || ls.creators >= 3) {
        devDelta -= n.depth === 1 ? 10 : 5;
        f.push({ severity: "yellow", area: "dev", text, href });
      } else f.push({ severity: "info", area: "dev", text, href });
    }
    if (n.depth === 1 && n.ruggers === 0 && n.holders === 0 && n.snipers === 0 && n.checked > 0 && !(ls && ls.rugs > 0)) {
      f.push({ severity: "green", area: "dev", text: `The dev's funder sent money to ${n.totalFunded} wallet${n.totalFunded > 1 ? "s" : ""}: no ruggers, holders or snipers among them` });
    }
  }
  return { devDelta, holderDelta, findings: f };
}
