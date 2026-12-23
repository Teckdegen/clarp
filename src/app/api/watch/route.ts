import { chainByKey } from "@/lib/chains";
import { watchedMoves } from "@/lib/engine/watch";
import { INFRA } from "@/lib/labels";
import { hasAlchemy, latestBlock, movesSince } from "@/lib/sources/history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const addr = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
/** Read a little behind the tip each time: new transfers can take a few blocks to show up. The page drops repeats. */
const OVERLAP = 60;
/** A tab that slept for hours shouldn't ask for everything since. */
const MAX_BEHIND = 7200;

/** Sells by the watched wallets since `block`. Without a block it just says where to start. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) ?? {};
  const chain = chainByKey(String(b.chain ?? ""));
  const wallets: string[] = Array.isArray(b.wallets) ? b.wallets.filter(addr).slice(0, 80).map((w: string) => w.toLowerCase()) : [];
  if (!chain || !addr(b.token) || !wallets.length) return Response.json({ error: "bad request" }, { status: 400 });
  if (!hasAlchemy(chain)) return Response.json({ error: `No live feed on ${chain.name} yet` }, { status: 422 });
  const token = b.token.toLowerCase();
  try {
    const tip = await latestBlock(chain);
    const since = Number(b.block);
    if (!Number.isSafeInteger(since) || since <= 0) return Response.json({ block: tip, moves: [] });
    const from = Math.max(Math.min(since, tip) - OVERLAP, tip - MAX_BEHIND, 0);
    const moves = watchedMoves(await movesSince(chain, token, from), new Set(wallets), (a) => INFRA.has(a) || a === token);
    return Response.json({ block: tip, moves });
  } catch {
    return Response.json({ error: "Couldn't reach the chain" }, { status: 502 });
  }
}
