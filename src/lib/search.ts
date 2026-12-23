// Clanker v5 tokens matching a ticker or name. Server only.
import { chainById } from "./chains";
import type { SearchHit } from "./query";
import { clankerSearch, isV5, type ClankerToken } from "./sources/clanker";

const norm = (s?: string) => (s ?? "").trim().replace(/^\$+/, "").toLowerCase();

/** Exact tickers first, then by market cap. Undefined when Clanker's search is down. */
export async function searchTokens(text: string): Promise<SearchHit[] | undefined> {
  // biggest, most traded today and newest, so both the real one and fresh copies show up
  const lists = await Promise.allSettled([clankerSearch(text, "market-cap"), clankerSearch(text, "tx-h24"), clankerSearch(text)]);
  const ok = lists.filter((l) => l.status === "fulfilled");
  if (!ok.length) return undefined;
  const byAddr = new Map<string, ClankerToken>();
  for (const l of ok) for (const t of l.value.tokens) if (t.contract_address && isV5(t)) byAddr.set(t.contract_address.toLowerCase(), t);
  const tokens: SearchHit[] = [];
  for (const [address, t] of byAddr) {
    const chain = chainById(t.chain_id)?.key;
    if (!chain) continue;
    tokens.push({ chain, address, name: t.name, symbol: t.symbol, image: t.img_url, marketCap: t.related?.market?.marketCap, deployedAt: t.deployed_at ?? t.created_at, exact: norm(t.symbol) === norm(text) });
  }
  tokens.sort((a, b) => Number(b.exact) - Number(a.exact) || (b.marketCap ?? 0) - (a.marketCap ?? 0));
  return tokens.slice(0, 6);
}
