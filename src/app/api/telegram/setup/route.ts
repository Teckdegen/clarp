import { hasBot, tg, webhookSecret } from "@/lib/telegram/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// www, because the bare domain redirects and Telegram doesn't follow redirects
const HOOK = "https://www.clarp.fun/api/telegram";

/**
 * Points the bot at this site. Safe for anyone to call: it only ever sets the same address,
 * and it won't take over a bot that is already connected somewhere else.
 */
export async function POST() {
  if (!hasBot()) return Response.json({ ok: false, error: "bot not configured" }, { status: 503 });
  const [me, info] = await Promise.all([
    tg<{ username?: string; can_read_all_group_messages?: boolean }>("getMe"),
    tg<{ url?: string; pending_update_count?: number; last_error_message?: string }>("getWebhookInfo"),
  ]);
  if (!me.ok || !info.ok) return Response.json({ ok: false, error: "telegram didn't accept the bot" }, { status: 502 });
  if (info.result?.url && info.result.url !== HOOK) return Response.json({ ok: false, error: "this bot is already connected to another app" }, { status: 409 });
  const set = await tg("setWebhook", { url: HOOK, secret_token: webhookSecret(), allowed_updates: ["message", "callback_query"], max_connections: 20 });
  await tg("setMyCommands", { commands: [{ command: "help", description: "How this works" }] });
  return Response.json({ ok: set.ok, bot: me.result?.username, readsGroups: Boolean(me.result?.can_read_all_group_messages), lastError: info.result?.last_error_message });
}
