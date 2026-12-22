// Other Clanker tokens using the same ticker, so people don't buy the wrong one.
import { chainById } from "../chains";
import { clankerSearch, isV5, type ClankerToken } from "../sources/clanker";
import type { Finding, SameTicker, TwinToken } from "../types";

const norm = (s?: string) => (s ?? "").trim().replace(/^\$+/, "").toLowerCase();
const PAGE = 20;
/** Below this a market cap is mostly the launch floor, not real demand. */
const REAL_CAP = 50_000;

export function pickTwins(
  self: { address: string; symbol: string; name?: string; marketCap?: number },
  found: ClankerToken[],
  dev: string[],
  capped: boolean,
): SameTicker {
  const devs = new Set(dev.map((d) => d.toLowerCase()));
  const byAddr = new Map<string, TwinToken>();
  for (const t of found) {
    const address = t.contract_address?.toLowerCase();
    if (!address || address === self.address.toLowerCase() || norm(t.symbol) !== norm(self.symbol)) continue;
    byAddr.set(address, {
      address,
      chain: chainById(t.chain_id)?.key,
      name: t.name,
      symbol: t.symbol,
      image: t.img_url,
      marketCap: t.related?.market?.marketCap,
      deployedAt: t.deployed_at ?? t.created_at,
      v5: isV5(t),
      sameDev: [t.msg_sender, t.admin].some((a) => a && devs.has(a.toLowerCase())),
    });
  }
  const all = [...byAddr.values()].sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
  const sameDev = all.filter((t) => t.sameDev).length;
  const biggest = all[0];
  const bigger = biggest && (biggest.marketCap ?? 0) >= REAL_CAP && (biggest.marketCap ?? 0) >= 3 * (self.marketCap ?? 0) ? biggest : undefined;
  // a clearly bigger one first, then the dev's own relaunches, then copies using the same name, then by size
  const rank = (t: TwinToken) => (t === bigger ? 0 : t.sameDev ? 1 : self.name && norm(t.name) === norm(self.name) ? 2 : 3);
  const top = [...all].sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  return { count: all.length, capped, sameDev, top, bigger };
}

export async function sameTicker(self: { address: string; symbol: string; name?: string; marketCap?: number }, dev: string[]): Promise<SameTicker> {
  const q = self.symbol.trim().replace(/^\$+/, "");
  const [big, recent] = await Promise.all([clankerSearch(q, "market-cap", PAGE), clankerSearch(q, undefined, PAGE)]);
  return pickTwins(self, [...big.tokens, ...recent.tokens], dev, big.total > PAGE);
}

/** Warnings only, no score change: anyone can copy a ticker, so it says nothing about this dev by itself. */
export function twinFindings(symbol: string, s: SameTicker | undefined, cap: (n: number) => string): Finding[] {
  if (!s?.count) return [];
  const out: Finding[] = [];
  const sym = `$${symbol.replace(/^\$+/, "")}`;
  if (s.bigger) out.push({ severity: "yellow", area: "market", text: `There's a bigger ${sym} at ${cap(s.bigger.marketCap!)} (${s.bigger.address.slice(0, 6)}…${s.bigger.address.slice(-4)}): check you have the right contract` });
  if (s.sameDev) out.push({ severity: "yellow", area: "dev", text: `Same dev launched ${s.sameDev} other ${sym} token${s.sameDev > 1 ? "s" : ""}` });
  if (!out.length) out.push({ severity: "info", area: "market", text: `${s.count}${s.capped ? "+" : ""} other Clanker token${s.count > 1 || s.capped ? "s" : ""} use ${sym}` });
  return out;
}
