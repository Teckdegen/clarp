// Mixer detection on a funding trail.
// Three kinds of evidence, strongest first:
//   1. a hop IS a known mixer contract (Tornado Cash, Railgun, ...) or GoPlus tags it "mixer use"
//   2. the money arrived in a mixer-sized amount with a relayer fee shaved off (0.1 / 1 / 10 / 100 minus ~0.05-3%)
//   3. layering: the money hopped through throwaway pass-through wallets (few txs, forwarded within hours)
import type { FundingTrace, MixerSignal, TraceNode } from "../types";

/** Known mixer / privacy-pool contracts (lowercase). Tornado's L2/BSC pools share addresses across chains. */
export const MIXERS: Record<string, string> = {
  // Tornado Cash, Ethereum ETH pools + router/proxy
  "0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc": "Tornado Cash (0.1 ETH pool)",
  "0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936": "Tornado Cash (1 ETH pool)",
  "0x910cbd523d972eb0a6f4cae4618ad62622b39dbf": "Tornado Cash (10 ETH pool)",
  "0xa160cdab225685da1d56aa342ad8841c3b53f291": "Tornado Cash (100 ETH pool)",
  "0xd90e2f925da726b50c4ed8d0fb90ad053324f31b": "Tornado Cash (router)",
  "0x722122df12d4e14e13ac3b6895a86e84145b6967": "Tornado Cash (proxy)",
  // Tornado Cash on BSC / Polygon / Arbitrum / Optimism (same deterministic addresses)
  "0x84443cfd09a48af6ef360c6976c5392ac5023a1f": "Tornado Cash (small pool)",
  "0xd47438c816c9e7f2e2888e060936a499af9582b3": "Tornado Cash (pool)",
  "0x330bdfade01ee9bf63c209ee33102dd334618e0a": "Tornado Cash (pool)",
  "0x1e34a77868e19a6647b1f2f47b51ed72dede95dd": "Tornado Cash (large pool)",
  // Tornado Cash Nova
  "0xd692fd2d0b2fbd2e52cfa5b5b9424bc981c30696": "Tornado Cash Nova",
  // Railgun
  "0xfa7093cdd9ee6932b4eb2c9e1cde7ce00b1fa4b9": "Railgun (privacy pool)",
};

/** No-KYC instant swap services: often used to break the trail, weaker than a real mixer. */
export const SWAPPERS: Record<string, string> = {
  "0x4e5b2e1dc63f6b91cb6cd759936495434c7e972f": "FixedFloat (no-KYC instant swap)",
};

const DENOMS = [0.1, 1, 10, 100];
const HOUR = 3600_000;

/** 0.1 / 1 / 10 / 100 with a relayer fee taken off (not an exact round number). */
export function mixerSized(value?: number): number | undefined {
  if (!value) return undefined;
  return DENOMS.find((d) => value < d * 0.9995 && value >= d * 0.97);
}

/** A wallet that received money and sent it on within hours, with almost no other activity. */
export function isPassThrough(node: TraceNode, child: TraceNode | undefined): boolean {
  if (node.kind !== "eoa" || node.txCount === undefined || node.txCount > 4) return false;
  if (!node.fundAt || !child?.fundAt) return false;
  const held = new Date(child.fundAt).getTime() - new Date(node.fundAt).getTime();
  return held >= 0 && held < 12 * HOUR;
}

export function mixerSignals(trace: FundingTrace): MixerSignal[] {
  const out: MixerSignal[] = [];
  const nodes = trace.nodes;

  for (const n of nodes) {
    if (n.kind === "mixer") {
      out.push({ level: "high", depth: n.depth, address: n.address, text: `Funded through ${n.label ?? "a mixer"} ${hops(n.depth)}` });
    } else if (n.mixerFlag) {
      out.push({ level: "high", depth: n.depth, address: n.address, text: `${hopName(n.depth)} is tagged by GoPlus for mixer use` });
    } else if (n.kind === "hub" && n.label && SWAPPERS[n.address]) {
      out.push({ level: "possible", depth: n.depth, address: n.address, text: `Funded through ${n.label} ${hops(n.depth)}, a common way to break the trail` });
    }
  }

  // relayer-fee-shaved mixer amounts (only meaningful on ETH-priced native coins, which is every chain we trace except BNB)
  for (let i = 0; i < nodes.length - 1; i++) {
    const n = nodes[i];
    const d = mixerSized(n.fundValue);
    if (d && n.chain !== "bsc") {
      out.push({
        level: "possible",
        depth: n.depth + 1,
        address: nodes[i + 1].address,
        text: `${i === 0 ? "Dev" : hopName(n.depth)} received ${n.fundValue!.toFixed(4)}: a ${d} ETH mixer note minus a relayer fee`,
      });
    }
  }

  // layering through throwaway wallets
  const passes: TraceNode[] = [];
  for (let i = 1; i < nodes.length; i++) if (isPassThrough(nodes[i], nodes[i - 1])) passes.push(nodes[i]);
  if (passes.length >= 2) {
    out.push({
      level: "possible",
      depth: passes[0].depth,
      address: passes[0].address,
      text: `Money hopped through ${passes.length} throwaway wallets, each forwarding it within hours: a classic way to hide where it came from`,
    });
  } else if (passes.length === 1) {
    out.push({
      level: "info",
      depth: passes[0].depth,
      address: passes[0].address,
      text: `${hopName(passes[0].depth)} is a throwaway pass-through wallet (${passes[0].txCount} txs, forwarded within hours)`,
    });
  }

  // strongest first, one line per hop
  const rank = { high: 0, possible: 1, info: 2 } as const;
  const seen = new Set<string>();
  return out
    .sort((a, b) => rank[a.level] - rank[b.level] || a.depth - b.depth)
    .filter((s) => (seen.has(s.text) ? false : (seen.add(s.text), true)));
}

const hopName = (d: number) => (d === 1 ? "The dev's funder" : `Hop ${d}`);
const hops = (d: number) => (d === 1 ? "directly" : `${d} hops back`);
