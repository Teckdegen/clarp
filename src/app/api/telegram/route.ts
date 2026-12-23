import { after } from "next/server";
import { fromTelegram } from "@/lib/telegram/api";
import { handleUpdate, type TgUpdate } from "@/lib/telegram/bot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Telegram delivers updates here. Answer at once, or it sends the same one again; the work happens after. */
export async function POST(req: Request) {
  if (!fromTelegram(req.headers.get("x-telegram-bot-api-secret-token"))) return new Response(null, { status: 401 });
  const update = (await req.json().catch(() => undefined)) as TgUpdate | undefined;
  if (update) after(() => handleUpdate(update));
  return Response.json({ ok: true });
}
