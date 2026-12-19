import { chainByKey, type ChainKey } from "@/lib/chains";
import { scanWallet } from "@/lib/engine/wallet";
import { ndjson, parseLists } from "@/lib/stream";
import { notifyOwner, walletMessage } from "@/lib/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const address = String(body.address ?? "");
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return Response.json({ error: "invalid address" }, { status: 400 });
  const chain = (body.chain && chainByKey(body.chain) ? body.chain : undefined) as ChainKey | undefined;
  const lists = parseLists(body);
  return ndjson(async (emit) => {
    const report = await scanWallet(address, chain, lists, emit);
    emit({ t: "result", kind: "wallet", data: report });
    await notifyOwner(walletMessage(report));
  });
}
