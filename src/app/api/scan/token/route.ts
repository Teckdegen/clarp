import { scanToken } from "@/lib/engine/token";
import { ndjson, parseLists } from "@/lib/stream";
import { OFFICIAL_LINE, OFFICIAL, isOfficial } from "@/lib/official";
import { isUnlisted, UNLISTED_LINE } from "@/lib/unlisted";
import { failedMessage, notifyOwner, tokenMessage } from "@/lib/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const address = String(body.address ?? "");
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return Response.json({ error: "invalid address" }, { status: 400 });
  if (isOfficial(OFFICIAL.chain, address)) return Response.json({ error: OFFICIAL_LINE }, { status: 403 });
  if (isUnlisted(address)) return Response.json({ error: UNLISTED_LINE }, { status: 403 });
  const lists = parseLists(body);
  return ndjson(async (emit) => {
    const report = await scanToken(address, lists, emit);
    if (report) emit({ t: "result", kind: "token", data: report });
    // the user already has their result; ping the owner after
    await notifyOwner(report ? tokenMessage(report) : failedMessage("token", address));
  });
}
