// What the wallets you're watching just did with a token.
import type { ExplorerTokenTx } from "../sources/explorer";
import { BURN } from "./dev";
import { collapseRouters } from "./swaps";

export interface Move {
  id: string;
  hash: string;
  wallet: string;
  kind: "sold" | "moved" | "burned";
  tokens: number;
  at: string;
}

/** Pure: the sells, burns and transfers out of the watched wallets. One entry per wallet and transaction. */
export function watchedMoves(transfers: ExplorerTokenTx[], watched: Set<string>, isInfra: (a: string) => boolean): Move[] {
  const out = new Map<string, Move>();
  for (const t of collapseRouters(transfers, isInfra)) {
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    // shuffling between the dev's own wallets isn't news
    if (!watched.has(from) || watched.has(to)) continue;
    const kind = BURN.test(to) ? "burned" : isInfra(to) ? "sold" : "moved";
    const id = `${t.hash}:${from}:${kind}`;
    const tokens = Number(t.value) / 10 ** Number(t.tokenDecimal || 18);
    const cur = out.get(id);
    if (cur) cur.tokens += tokens;
    else out.set(id, { id, hash: t.hash, wallet: from, kind, tokens, at: new Date(Number(t.timeStamp) * 1000).toISOString() });
  }
  return [...out.values()];
}
