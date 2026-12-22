/**
 * Owner pings: every finished scan sends a short Telegram message to the site owner.
 * Server only. Needs TELEGRAM_BOT_TOKEN and TELEGRAM_USER_ID in .env.local; without them it does nothing.
 * It sends what was scanned (token, score, link), never anything about who scanned it.
 */
import type { TokenReport, WalletReport } from "./types";
import { siteUrl } from "./site";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const site = siteUrl;

const DOT: Record<string, string> = { "LOOKS LEGIT": "🟢", MIXED: "🟡", SKETCHY: "🟠", "LIKELY RUG": "🔴" };

/** So a thin scan never reads like a full one. */
const partial = (r: { coverage?: { checked: number; total: number } }) =>
  r.coverage && r.coverage.checked < r.coverage.total ? ` · incomplete, ${r.coverage.checked}/${r.coverage.total} checks` : "";

export function tokenMessage(r: TokenReport): string {
  const t = r.token;
  const s = r.scores;
  const reds = r.findings.filter((f) => f.severity === "red").length;
  const name = esc(t.name || "Unknown");
  const sym = t.symbol ? ` ($${esc(t.symbol)})` : "";
  return [
    `🔎 <b>New scan</b> · token`,
    `${name}${sym} on ${esc(t.chain)}`,
    `${DOT[s.verdict] ?? "⚪"} <b>${s.total}/100</b> · ${esc(s.verdict.toLowerCase())} · ${reds} red flag${reds === 1 ? "" : "s"}${partial(r)}`,
    `<a href="${site()}/token/${t.chain}/${t.address}">${short(t.address)}</a>`,
  ].join("\n");
}

export function walletMessage(r: WalletReport): string {
  const bad = (r.launches?.launches ?? []).filter((l) => l.status === "RUGGED" || l.status === "DEAD").length;
  return [
    `🔎 <b>New scan</b> · dev wallet`,
    `${short(r.address)} on ${esc(r.chain)}`,
    `<b>${r.devScore}/100</b> · ${esc(String(r.devLabel).toLowerCase())} · ${r.launches?.total ?? 0} launches, ${bad} rugged or dead${partial(r)}`,
    `<a href="${site()}/address/${r.chain}/${r.address}">open report</a>`,
  ].join("\n");
}

export function failedMessage(kind: "token" | "wallet", address: string): string {
  return `🔎 <b>New scan</b> · ${kind}\n${short(address)} · couldn't finish (not a Clanker v5 token, or data unavailable)`;
}

/** Fire one Telegram message. Never throws and never holds a scan up for more than a few seconds. */
export async function notifyOwner(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chat = process.env.TELEGRAM_USER_ID?.trim();
  if (!token || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // a missed ping must never break a scan
  }
}
