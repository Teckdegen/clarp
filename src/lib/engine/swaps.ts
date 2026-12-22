// Routers and aggregators sit between the pool and the trader: PoolManager → aggregator → wallet.
// Inside one swap, any address that receives the token and passes (almost) all of it on is a pass-through.
// Rewrite it as the pool so the real buyer / seller is credited.
import type { ExplorerTokenTx } from "../sources/explorer";

const POOL_SENTINEL = "0x000000000004444c5dc75cb358380d2e3de08a90"; // v4 PoolManager (in INFRA)

export function collapseRouters(transfers: ExplorerTokenTx[], isInfra: (a: string) => boolean): ExplorerTokenTx[] {
  const byTx = new Map<string, ExplorerTokenTx[]>();
  for (const t of transfers) byTx.set(t.hash, [...(byTx.get(t.hash) ?? []), t]);
  const passThrough = new Map<string, Set<string>>();
  for (const [hash, txs] of byTx) {
    if (txs.length < 2) continue;
    // Only swaps: a tx that never touches the pool (a multi-send airdrop, say) is left alone.
    if (!txs.some((t) => isInfra(t.from.toLowerCase()) || isInfra(t.to.toLowerCase()))) continue;
    const flow = new Map<string, { in: number; out: number }>();
    for (const t of txs) {
      const v = Number(t.value);
      const to = flow.get(t.to.toLowerCase()) ?? { in: 0, out: 0 };
      to.in += v;
      flow.set(t.to.toLowerCase(), to);
      const from = flow.get(t.from.toLowerCase()) ?? { in: 0, out: 0 };
      from.out += v;
      flow.set(t.from.toLowerCase(), from);
    }
    // Trades can hop through several contracts, so a router doesn't have to touch the pool itself:
    // ending a swap with nothing of what it received is enough.
    const set = new Set<string>();
    for (const [a, x] of flow) if (!isInfra(a) && x.in > 0 && x.out > 0 && Math.abs(x.in - x.out) <= x.in * 0.02) set.add(a);
    if (set.size) passThrough.set(hash, set);
  }
  if (!passThrough.size) return transfers;
  const out: ExplorerTokenTx[] = [];
  for (const t of transfers) {
    const set = passThrough.get(t.hash);
    if (!set) {
      out.push(t);
      continue;
    }
    const from = set.has(t.from.toLowerCase()) ? POOL_SENTINEL : t.from;
    const to = set.has(t.to.toLowerCase()) ? POOL_SENTINEL : t.to;
    if (isInfra(from.toLowerCase()) && isInfra(to.toLowerCase())) continue;
    out.push({ ...t, from, to });
  }
  return out;
}
