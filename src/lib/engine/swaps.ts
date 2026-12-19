// Routers and aggregators sit between the pool and the trader: PoolManager → aggregator → wallet.
// Inside one transaction, any wallet-side address that receives the token and passes (almost) all of it on,
// with the pool on one side, is a pass-through. Rewrite it as the pool so the real buyer / seller is credited.
import type { ExplorerTokenTx } from "../sources/explorer";

const POOL_SENTINEL = "0x000000000004444c5dc75cb358380d2e3de08a90"; // v4 PoolManager (in INFRA)

export function collapseRouters(transfers: ExplorerTokenTx[], isInfra: (a: string) => boolean): ExplorerTokenTx[] {
  const byTx = new Map<string, ExplorerTokenTx[]>();
  for (const t of transfers) byTx.set(t.hash, [...(byTx.get(t.hash) ?? []), t]);
  const passThrough = new Map<string, Set<string>>();
  for (const [hash, txs] of byTx) {
    if (txs.length < 2) continue;
    const flow = new Map<string, { in: number; out: number; poolSide: boolean }>();
    for (const t of txs) {
      const f = t.from.toLowerCase();
      const to = t.to.toLowerCase();
      const v = Number(t.value);
      const a = flow.get(to) ?? { in: 0, out: 0, poolSide: false };
      a.in += v;
      if (isInfra(f)) a.poolSide = true;
      flow.set(to, a);
      const b = flow.get(f) ?? { in: 0, out: 0, poolSide: false };
      b.out += v;
      if (isInfra(to)) b.poolSide = true;
      flow.set(f, b);
    }
    const set = new Set<string>();
    for (const [a, x] of flow) if (!isInfra(a) && x.in > 0 && x.out > 0 && x.poolSide && Math.abs(x.in - x.out) <= x.in * 0.02) set.add(a);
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
