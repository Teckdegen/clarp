// Funding-chain tracing: who funded this wallet, who funded them, ... and is any of them a rugger.
import { CHAIN_LIST, chainById, chainByKey, type Chain } from "../chains";
import { fetchJson } from "../http";
import { BRIDGES, HUB_NONCE, HUBS } from "../labels";
import { MIXERS, mixerSignals, SWAPPERS } from "./mixer";
import { hasExplorer, txlist, txlistInternal } from "../sources/explorer";
import { hasHistory } from "../sources/history";
import { goplusAddressFlags, WEAK_GOPLUS } from "../sources/goplus";
import { alchemyFirstInbound, hasRpc, isContract, nonce } from "../sources/rpc";
import type { FundingTrace, HopKind, LocalLists, TraceNode } from "../types";
import { isSerialRugger } from "./classify";
import { quickClankerRecord } from "./launches";

export interface Funding {
  from: string;
  hash: string;
  value?: number;
  at?: string;
}

/** The earliest inbound native transfer into `address` with value > 0. */
export async function findFunder(chain: Chain, address: string): Promise<Funding | undefined> {
  const a = address.toLowerCase();
  try {
    const transfers = await alchemyFirstInbound(chain, a);
    if (transfers) {
      const t = transfers.find((x) => (x.value ?? 0) > 0 && x.from);
      if (t) return { from: t.from.toLowerCase(), hash: t.hash, value: t.value ?? undefined, at: t.metadata?.blockTimestamp };
      if (transfers.length === 0 && !hasExplorer(chain)) return undefined;
    }
  } catch {
    /* fall through to explorer */
  }
  if (!hasExplorer(chain)) return undefined;
  const [ext, int] = await Promise.all([
    txlist(chain, a, "asc", 25).catch(() => []),
    txlistInternal(chain, a, "asc", 25).catch(() => []),
  ]);
  const inbound = [...ext, ...int]
    .filter((t) => t.to?.toLowerCase() === a && t.value !== "0" && t.isError !== "1" && t.from)
    .sort((x, y) => Number(x.timeStamp) - Number(y.timeStamp));
  const first = inbound[0];
  if (!first) return undefined;
  return {
    from: first.from.toLowerCase(),
    hash: first.hash,
    value: Number(first.value) / 1e18,
    at: new Date(Number(first.timeStamp) * 1000).toISOString(),
  };
}

/** Is this wallet a hub (exchange/bridge/contract) where tracing should stop? */
export async function classifyAddress(chain: Chain, address: string, lists: LocalLists): Promise<{ kind: HopKind; label?: string; txCount?: number }> {
  const a = address.toLowerCase();
  const localHub = lists.hubs.find((h) => h.address.toLowerCase() === a);
  if (localHub) return { kind: "hub", label: localHub.label };
  if (MIXERS[a]) return { kind: "mixer", label: MIXERS[a] };
  if (SWAPPERS[a]) return { kind: "hub", label: SWAPPERS[a] };
  if (BRIDGES[a]) return { kind: "bridge", label: BRIDGES[a] };
  if (HUBS[a]) return { kind: "hub", label: HUBS[a] };
  if (!hasRpc(chain)) return { kind: "unknown" };
  try {
    if (await isContract(chain, a)) return { kind: "contract", label: "contract / smart wallet" };
    const n = await nonce(chain, a);
    if (n > HUB_NONCE) return { kind: "hub", label: `high-activity wallet (${n.toLocaleString()} txs)`, txCount: n };
    return { kind: "eoa", txCount: n };
  } catch {
    return { kind: "unknown" };
  }
}

/** Relay bridge: find who sent the funds on the origin chain. */
async function relayOrigin(hash: string): Promise<{ chain: Chain; user: string } | undefined> {
  try {
    // Relay's request API needs a (free) key since v3: set RELAY_API_KEY.
    const key = process.env.RELAY_API_KEY;
    if (!key) return undefined;
    const r = await fetchJson<{ requests?: { user?: string; data?: { inTxs?: { chainId?: number }[] } }[] }>(
      `https://api.relay.link/requests/v3?hash=${hash}`,
      { ttl: 86400, headers: { "x-api-key": key } },
    );
    const req = r.requests?.[0];
    const chainId = req?.data?.inTxs?.[0]?.chainId;
    const chain = chainId ? chainById(chainId) : undefined;
    if (req?.user && chain) return { chain, user: req.user.toLowerCase() };
  } catch {
    /* unknown bridge request */
  }
  return undefined;
}

/** Rugger checks for one hop: local list, GoPlus, and its own Clanker launch record. */
async function inspectHop(chain: Chain, node: TraceNode, lists: LocalLists) {
  const a = node.address;
  if (lists.flagged.some((f) => f.toLowerCase() === a)) node.flags.push("flagged in your local list");
  const [gp, rec] = await Promise.all([
    goplusAddressFlags(chain, a).catch(() => [] as string[]),
    quickClankerRecord(a).catch(() => undefined),
  ]);
  if (gp.includes("mixer use")) node.mixerFlag = true;
  node.flags.push(...gp.filter((f) => !WEAK_GOPLUS.has(f) && f !== "mixer use").map((f) => `GoPlus: ${f}`));
  if (rec && rec.launches > 0) {
    node.launches = rec.launches;
    node.rugs = rec.rugs;
    if (isSerialRugger({ analysed: rec.analysed, rugged: 0, dead: rec.rugs })) node.flags.push(`serial launcher: ${rec.rugs}/${rec.analysed} dead or rugged`);
  }
  node.isRugger = node.flags.length > 0;
}

export async function traceFunding(
  chain: Chain,
  root: string,
  lists: LocalLists,
  opts: { depth?: number; onHop?: (n: TraceNode) => void } = {},
): Promise<FundingTrace> {
  const depth = opts.depth ?? 3;
  const nodes: TraceNode[] = [];
  let current = root.toLowerCase();
  let currentChain = chain;
  let stoppedReason: string | undefined;
  const seen = new Set<string>();

  const rootKind = await classifyAddress(currentChain, current, lists);
  nodes.push({ address: current, depth: 0, chain: currentChain.key, kind: rootKind.kind, label: rootKind.label, txCount: rootKind.txCount, flags: [], isRugger: false });
  if (lists.flagged.some((f) => f.toLowerCase() === current)) nodes[0].flags.push("flagged in your local list");

  for (let d = 1; d <= depth; d++) {
    seen.add(current);
    const funding = await findFunder(currentChain, current);
    const child = nodes[nodes.length - 1];
    if (!funding) {
      stoppedReason = hasHistory(currentChain) ? "no inbound funding found" : `no history for ${currentChain.name}`;
      break;
    }
    child.fundedBy = funding.from;
    child.fundTx = funding.hash;
    child.fundValue = funding.value;
    child.fundAt = funding.at;
    if (seen.has(funding.from)) {
      stoppedReason = "funding loop";
      break;
    }
    const cls = await classifyAddress(currentChain, funding.from, lists);
    const node: TraceNode = { address: funding.from, depth: d, chain: currentChain.key, kind: cls.kind, label: cls.label, txCount: cls.txCount, flags: [], isRugger: false };
    nodes.push(node);

    if (cls.kind === "bridge") {
      const origin = await relayOrigin(funding.hash);
      if (origin) {
        const hop: TraceNode = {
          address: origin.user,
          depth: d,
          chain: origin.chain.key,
          kind: "eoa",
          label: `bridged from ${origin.chain.name}`,
          flags: [],
          isRugger: false,
        };
        node.fundedBy = origin.user;
        nodes.push(hop);
        await inspectHop(origin.chain, hop, lists);
        opts.onHop?.(hop);
        current = origin.user;
        currentChain = origin.chain;
        continue;
      }
      stoppedReason = process.env.RELAY_API_KEY ? `bridge (${cls.label}): origin not resolved` : `bridge (${cls.label}): add RELAY_API_KEY to follow it`;
      opts.onHop?.(node);
      break;
    }
    if (cls.kind === "mixer") {
      stoppedReason = `${cls.label}: a mixer. Nobody can follow the money past here, which is the point of using one`;
      opts.onHop?.(node);
      break;
    }
    if (cls.kind === "hub" || cls.kind === "contract") {
      stoppedReason = `${cls.label ?? cls.kind} — tracing stops at exchanges, services and contracts`;
      opts.onHop?.(node);
      break;
    }
    await inspectHop(currentChain, node, lists);
    opts.onHop?.(node);
    current = funding.from;
  }
  if (!stoppedReason && nodes.length > depth) stoppedReason = `max depth ${depth}`;
  const ruggerHop = nodes.filter((n) => n.depth > 0 && n.isRugger).map((n) => n.depth).sort((a, b) => a - b)[0];
  const trace: FundingTrace = { root: root.toLowerCase(), chain: chain.key, nodes, ruggerHop, stoppedReason };
  trace.mixer = mixerSignals(trace);
  return trace;
}

/** Try the trace on several chains (in order) and keep the first that finds a funder, else the longest. */
export async function traceAuto(
  chains: Chain[],
  root: string,
  lists: LocalLists,
  onProgress?: (msg: string) => void,
): Promise<{ trace: FundingTrace; chain: Chain } | undefined> {
  let best: { trace: FundingTrace; chain: Chain } | undefined;
  for (const c of chains) {
    onProgress?.(`looking on ${c.name}`);
    const t = await traceFunding(c, root, lists, { onHop: (n) => onProgress?.(`${c.name} hop ${n.depth}: ${n.address.slice(0, 8)}… ${n.label ?? n.kind}${n.isRugger ? " ⚠ RUGGER" : ""}`) });
    if (!best || t.nodes.length > best.trace.nodes.length) best = { trace: t, chain: c };
    if (t.nodes.length > 1) break;
  }
  return best;
}

/** Chains worth tracing a wallet on: its own launch chains first, then the hint, then any readable chain. */
export function traceChains(launchChains: string[], hint?: string): Chain[] {
  const counts = new Map<string, number>();
  for (const k of launchChains) counts.set(k, (counts.get(k) ?? 0) + 1);
  const order = [...counts.entries()].sort((x, y) => y[1] - x[1]).map(([k]) => k);
  const keys = [...new Set([hint, ...order, "base", ...CHAIN_LIST.map((c) => c.key)].filter(Boolean) as string[])];
  return keys.map((k) => chainByKey(k)).filter((c): c is Chain => Boolean(c && hasHistory(c))).slice(0, 3);
}
