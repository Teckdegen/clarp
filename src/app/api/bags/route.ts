import { walletBags } from "@/lib/engine/bags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const a = new URL(req.url).searchParams.get("address") ?? "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return Response.json({ error: "invalid address" }, { status: 400 });
  try {
    return Response.json(await walletBags(a), { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Couldn't read this wallet right now" }, { status: 502 });
  }
}
