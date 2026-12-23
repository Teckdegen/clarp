// Thin Telegram client. Server only. The bot token never leaves this file.
import { createHmac, timingSafeEqual } from "node:crypto";

const botToken = () => process.env.TELEGRAM_SCAN_BOT_TOKEN?.trim();
export const hasBot = () => Boolean(botToken());

export interface TgResult<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
}

async function call<T>(method: string, init: RequestInit): Promise<TgResult<T>> {
  const token = botToken();
  if (!token) return { ok: false, description: "bot not configured" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", ...init, signal: AbortSignal.timeout(15_000) });
    const r = (await res.json()) as TgResult<T>;
    if (!r.ok && !/not modified/.test(r.description ?? "")) console.warn(`telegram ${method}: ${r.description}`);
    return r;
  } catch {
    return { ok: false, description: "telegram unreachable" };
  }
}

/** Never throws, and never puts the token in an error. */
export const tg = <T = unknown>(method: string, body: Record<string, unknown> = {}) =>
  call<T>(method, { headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** The same call with a file attached. */
export function tgUpload<T = unknown>(method: string, body: Record<string, unknown>, field: string, file: Blob, name: string) {
  const form = new FormData();
  for (const [k, v] of Object.entries(body)) form.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  form.set(field, file, name);
  return call<T>(method, { body: form });
}

/** What Telegram must send back with every update. Derived from the bot token, so there's nothing extra to set up. */
export function webhookSecret(): string {
  return createHmac("sha256", botToken() ?? "").update("clarp-webhook-v1").digest("hex");
}

export function fromTelegram(header: string | null): boolean {
  if (!hasBot() || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(webhookSecret());
  return a.length === b.length && timingSafeEqual(a, b);
}
