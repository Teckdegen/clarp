import { resolveToken } from "@/lib/engine/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Clanker v5 token -> token page. Not a token at all -> wallet page. Other tokens -> refused with a reason. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(q)) return Response.json({ error: "Paste a 0x contract or wallet address" }, { status: 400 });
  const r = await resolveToken(q);
  if (r.ok) return Response.json({ kind: "token", chain: r.token.chain, address: r.token.address, name: r.token.name, symbol: r.token.symbol });
  if (r.reason === "not-clanker" && r.message === "Not a Clanker token.") {
    // Not a known token anywhere: treat it as a wallet (dev lookup).
    return Response.json({ kind: "wallet", chain: "base", address: q.toLowerCase() });
  }
  return Response.json({ error: r.message }, { status: 422 });
}
