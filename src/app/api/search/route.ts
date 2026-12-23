import { parseQuery } from "@/lib/query";
import { searchTokens } from "@/lib/search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Clanker v5 tokens matching a ticker or name: exact tickers first, then by market cap. */
export async function GET(req: Request) {
  const p = parseQuery(new URL(req.url).searchParams.get("q") ?? "");
  if (p.kind !== "ticker") return Response.json({ tokens: [] });
  const tokens = await searchTokens(p.text);
  if (!tokens) return Response.json({ error: "Search is down right now, paste the address" }, { status: 502 });
  return Response.json({ tokens });
}
