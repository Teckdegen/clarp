// The dev's life on Solana: find their wallets there, what each launched on pump.fun and other launchpads,
// then walk back through who funded them and check those wallets the same way.
import { pool } from "../http";
import { isSolAddress, launchLabCoins, pumpCoins, solanaLinks, solFunding, type SolCoin } from "../sources/solana";
import type { Finding, SolanaCoin, SolanaReport, SolanaWallet } from "../types";
import { classifyLaunch, isSerialRugger } from "./classify";
import { ledger } from "./ledger";
import { short } from "./step";

const MAX_WALLETS = 4;
const MAX_HOPS = 3;

function judge(c: SolCoin): SolanaCoin {
  const v = classifyLaunch({ deployedAt: c.createdAt, marketCap: c.marketCap, liquidityUsd: c.liquidityUsd, athMarketCap: c.athMarketCap, lastTradeAt: c.lastTradeAt, hasMarket: c.marketCap !== undefined });
  return { mint: c.mint, name: c.name, symbol: c.symbol, image: c.image, launchpad: c.launchpad, createdAt: c.createdAt, marketCap: c.marketCap, athMarketCap: c.athMarketCap, status: v.status, reason: v.reason };
}

async function record(w: SolanaWallet) {
  const [pump, lab] = await Promise.all([pumpCoins(w.address).catch(() => undefined), launchLabCoins(w.address).catch(() => undefined)]);
  if (!pump) w.unread.push("pump.fun");
  if (!lab) w.unread.push("LaunchLab");
  const coins = [...(pump?.coins ?? []), ...(lab?.coins ?? [])].map(judge);
  const n = (s: SolanaCoin["status"]) => coins.filter((c) => c.status === s).length;
  w.total = (pump?.total ?? 0) + (lab?.total ?? 0);
  w.rugged = n("RUGGED");
  w.dead = n("DEAD");
  w.alive = n("ALIVE");
  w.coins = coins.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).slice(0, 25);
  w.isRugger = isSerialRugger({ analysed: w.rugged + w.dead + w.alive, rugged: w.rugged, dead: w.dead });
}

export async function solanaHistory(evmWallets: string[], farcaster: string[], onProgress?: (m: string) => void): Promise<SolanaReport> {
  const wallets: SolanaWallet[] = [];
  const add = (address: string, link: SolanaWallet["link"], via: string, depth = 0) => {
    const w: SolanaWallet = { address, link, via, depth, total: 0, rugged: 0, dead: 0, alive: 0, coins: [], unread: [], isRugger: false };
    wallets.push(w);
    return w;
  };
  const known = () => new Set(wallets.map((w) => w.address));

  for (const a of new Set(farcaster.filter(isSolAddress))) add(a, "farcaster", "on their Farcaster");
  const found = await Promise.all(evmWallets.slice(0, 4).map(solanaLinks));
  const failed = [...new Set(found.flatMap((f) => f.failed))];
  const links = found.flatMap((f) => f.links);
  // where the dev sent money says more than who sent them some: anyone can bridge a dollar to a stranger
  for (const dir of ["out", "in"] as const)
    for (const l of links.filter((x) => x.dir === dir)) if (!known().has(l.address)) add(l.address, dir === "out" ? "sent" : "received", dir === "out" ? `dev bridged to it (${l.bridge})` : `bridged money to the dev (${l.bridge})`);

  const roots = wallets.splice(0, wallets.length).slice(0, MAX_WALLETS);
  wallets.push(...roots);
  if (!roots.length) return { wallets, failed };
  onProgress?.(`${roots.length} Solana wallet${roots.length === 1 ? "" : "s"} found, checking launches`);

  await Promise.all(roots.map(record));
  await pool(roots, 2, async (root) => {
    let cur = root;
    for (let d = 1; d <= MAX_HOPS; d++) {
      const f = await solFunding(cur.address).catch(() => undefined);
      if (!f) return void cur.unread.push("funding");
      if (f.busy) return void (cur.busy = true);
      if (!f.from) return;
      Object.assign(cur, { fundedBy: f.from, fundedSol: f.sol, fundedAt: f.at, fundTx: f.tx });
      if (known().has(f.from)) return;
      onProgress?.(`Solana hop ${d}: ${short(f.from)}`);
      const hop = add(f.from, "funder", `funded ${short(cur.address)}`, d);
      // an exchange's own launch record would say nothing about the dev
      const own = await solFunding(hop.address).catch(() => undefined);
      if (own?.busy) return void (hop.busy = true);
      await record(hop);
      cur = hop;
    }
  });
  // keep each trail together: wallet, then its funders in order
  const by = new Map(wallets.map((w) => [w.address, w]));
  const ordered = new Set<SolanaWallet>();
  for (const r of roots) for (let w: SolanaWallet | undefined = r; w && !ordered.has(w); w = w.fundedBy ? by.get(w.fundedBy) : undefined) ordered.add(w);
  return { wallets: [...ordered], failed };
}

export function scoreSolana(s: SolanaReport | undefined): { devDelta: number; findings: Finding[] } {
  let devDelta = 0;
  const f = ledger(() => devDelta);
  for (const w of s?.wallets ?? []) {
    if (!w.total) continue;
    const judged = w.rugged + w.dead + w.alive;
    const bad = w.rugged + w.dead;
    const pads = [...new Set(w.coins.map((c) => c.launchpad))].slice(0, 3).join(", ") || "Solana";
    const who =
      w.link === "farcaster" ? "The dev's Solana wallet" : w.link === "sent" ? "A Solana wallet the dev bridged money to" : w.link === "received" ? "A Solana wallet that bridged money to the dev" : `A wallet ${w.depth} hop${w.depth > 1 ? "s" : ""} back on Solana`;
    const href = `https://solscan.io/account/${w.address}`;
    const count = `${w.total.toLocaleString()} token${w.total === 1 ? "" : "s"} on ${pads}`;
    if (w.isRugger) {
      devDelta -= w.link === "farcaster" ? 30 : w.link === "sent" ? 15 : 10;
      f.push({ severity: w.link === "farcaster" || w.link === "sent" ? "red" : "yellow", area: "dev", text: `${who} launched ${count}: ${bad} of the ${judged} we could check rugged or died`, href });
    } else if (bad && w.link === "farcaster") {
      devDelta -= Math.min(10, bad * 5);
      f.push({ severity: "yellow", area: "dev", text: `${who} launched ${count}: ${bad} rugged or died`, href });
    } else f.push({ severity: "info", area: "dev", text: `${who} launched ${count}${bad ? `: ${bad} rugged or died` : ""}`, href });
  }
  // several linked wallets shouldn't stack into a zero on their own
  const capped = Math.max(-45, devDelta);
  return { devDelta: capped, findings: f };
}

/** One line for the scan log. */
export function solanaDetail(s: SolanaReport): string {
  const roots = s.wallets.filter((w) => w.depth === 0).length;
  if (!roots) return s.failed.length ? `couldn't reach ${s.failed.join(" and ")}` : "no Solana wallet tied to the dev";
  const total = s.wallets.reduce((a, w) => a + w.total, 0);
  const bad = s.wallets.reduce((a, w) => a + w.rugged + w.dead, 0);
  return `${roots} wallet${roots === 1 ? "" : "s"} · ${s.wallets.length - roots} hops back · ${total.toLocaleString()} launches · ${bad} rugged or dead`;
}
