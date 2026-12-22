import { chainById } from "@/lib/chains";
import { clankerSearch, isV5, type ClankerToken } from "@/lib/sources/clanker";
import { parseQuery, type SearchHit } from "@/lib/query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const norm = (s?: string) => (s ?? "").trim().replace(/^\$+/, "").toLowerCase();

/** Clanker v5 tokens matching a ticker or name: exact tickers first, then by market cap. */
export async function GET(req: Request) {
  const p = parseQuery(new URL(req.url).searchParams.get("q") ?? "");
  if (p.kind !== "ticker") return Response.json({ tokens: [] });
  // biggest, most traded today and newest, so both the real one and fresh copies show up
  const lists = await Promise.allSettled([clankerSearch(p.text, "market-cap"), clankerSearch(p.text, "tx-h24"), clankerSearch(p.text)]);
  const ok = lists.filter((l) => l.status === "fulfilled");
  if (!ok.length) return Response.json({ error: "Search is down right now, paste the address" }, { status: 502 });
  const byAddr = new Map<string, ClankerToken>();
  for (const l of ok) for (const t of l.value.tokens) if (t.contract_address && isV5(t)) byAddr.set(t.contract_address.toLowerCase(), t);
  const tokens: SearchHit[] = [];
  for (const [address, t] of byAddr) {
    const chain = chainById(t.chain_id)?.key;
    if (!chain) continue;
    tokens.push({ chain, address, name: t.name, symbol: t.symbol, image: t.img_url, marketCap: t.related?.market?.marketCap, deployedAt: t.deployed_at ?? t.created_at, exact: norm(t.symbol) === norm(p.text) });
  }
  tokens.sort((a, b) => Number(b.exact) - Number(a.exact) || (b.marketCap ?? 0) - (a.marketCap ?? 0));
  return Response.json({ tokens: tokens.slice(0, 6) });
}
