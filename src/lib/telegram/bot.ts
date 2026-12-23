// The Telegram bot: someone drops a CA or a $ticker, it replies with a card, then fills in the full scan.
import { chainByKey } from "../chains";
import { resolveToken, scanToken } from "../engine/token";
import { notifyOwner, tokenMessage } from "../notify";
import { isOfficial, OFFICIAL, isLive } from "../official";
import { parseQuery } from "../query";
import { searchTokens } from "../search";
import { clankerHolders } from "../sources/clanker";
import { bestPair, dexTokens } from "../sources/market";
import type { TokenInfo, TokenReport } from "../types";
import { isUnlisted, UNLISTED_LINE } from "../unlisted";
import { tg } from "./api";
import type { ScanEvent } from "../types";
import { buttons, card, type CardInput } from "./card";
import { sendWelcome } from "./welcome";

export interface TgUser {
  id: number;
  is_bot?: boolean;
}
export interface TgMessage {
  message_id: number;
  message_thread_id?: number;
  is_topic_message?: boolean;
  chat: { id: number; type: string };
  from?: TgUser;
  text?: string;
  caption?: string;
  photo?: unknown[];
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage };
}

export type Ask = { kind: "help" } | { kind: "token"; address: string; loud: boolean } | { kind: "ticker"; text: string; loud: boolean };

/** What a message is asking for. In groups the bot stays quiet unless it's clearly being asked. */
export function readMessage(text: string, isPrivate: boolean): Ask | undefined {
  const cmd = text.trim().match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (cmd) {
    const name = cmd[1].toLowerCase();
    if (name === "start" || name === "help") return { kind: "help" };
    if (name !== "scan" && name !== "s") return undefined;
    const p = parseQuery(cmd[2] ?? "");
    if (p.kind === "address") return { kind: "token", address: p.address.toLowerCase(), loud: true };
    if (p.kind === "ticker") return { kind: "ticker", text: p.text, loud: true };
    return { kind: "help" };
  }
  const p = parseQuery(text);
  if (p.kind === "address") return { kind: "token", address: p.address.toLowerCase(), loud: isPrivate };
  if (p.kind !== "ticker") return undefined;
  const cashtag = /^\$[\p{L}\p{N}_-]{2,20}$/u.test(text.trim()) && !/^\$[\d.,]+[kmb]?$/i.test(text.trim());
  return cashtag || isPrivate ? { kind: "ticker", text: p.text, loud: isPrivate } : undefined;
}

// ---------------------------------------------------------------- limits
// Kept in memory, so they are per server instance: enough to stop one chat from burning the data quota.
const hits = new Map<string, number[]>();
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return false;
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(key, recent);
  return true;
}

// what each scan step is called on the card
const STEPS: Record<string, string> = {
  resolve: "reading the launch", creator: "looking up the creator", dev: "finding the dev", tech: "website and code", security: "contract security", twins: "copies of this ticker",
  holders: "holders and linked wallets", devsells: "dev buys and sells", launches: "the dev's past launches", solana: "launches on Solana", trace: "who funded the dev",
  network: "who else they funded", flow: "recent trades", traders: "who took profit", devflags: "the dev's reputation",
};
interface Progress {
  done: Set<string>;
  open: string[];
}
const progress = new Map<string, Progress>();
export function track(p: Progress, e: ScanEvent) {
  if (e.t !== "step" || !STEPS[e.id]) return;
  if (e.status === "run") {
    if (!p.open.includes(e.id)) p.open.push(e.id);
  } else {
    p.open = p.open.filter((x) => x !== e.id);
    p.done.add(e.id);
  }
}
const progressOf = (address: string): CardInput["progress"] => {
  const p = progress.get(address);
  const doing = p?.open.at(-1);
  return p && doing ? { done: p.done.size, total: Object.keys(STEPS).length, doing: STEPS[doing] } : undefined;
};

const REPORT_TTL = 10 * 60_000;
const reports = new Map<string, { at: number; report: TokenReport }>();
const running = new Map<string, Promise<TokenReport | undefined>>();
const MAX_SCANS = 4;
/** the route may run for 300s; leave time to write the last message */
const SCAN_MS = 250_000;

const cached = (address: string) => {
  const r = reports.get(address);
  return r && Date.now() - r.at < REPORT_TTL ? r.report : undefined;
};

/** One scan per token at a time: ten people pasting the same CA share it. */
function scan(address: string): Promise<TokenReport | undefined> {
  const going = running.get(address);
  if (going) return going;
  const steps: Progress = { done: new Set(), open: [] };
  progress.set(address, steps);
  const job = scanToken(address, { flagged: [], hubs: [] }, (e) => track(steps, e))
    .then((report) => {
      if (report) {
        if (reports.size > 200) reports.delete(reports.keys().next().value as string);
        reports.set(address, { at: Date.now(), report });
      }
      return report;
    })
    .catch(() => undefined)
    .finally(() => {
      running.delete(address);
      progress.delete(address);
    });
  running.set(address, job);
  return job;
}

// ---------------------------------------------------------------- replies
const thread = (m: TgMessage) => (m.is_topic_message && m.message_thread_id ? { message_thread_id: m.message_thread_id } : {});

const say = (m: TgMessage, text: string) =>
  tg("sendMessage", { chat_id: m.chat.id, ...thread(m), text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } });

async function quick(token: TokenInfo): Promise<Pick<CardInput, "pair" | "holders">> {
  const chain = chainByKey(token.chain);
  const [pairs, list] = await Promise.all([chain ? dexTokens(chain, [token.address]).catch(() => []) : [], clankerHolders(token.address).catch(() => undefined)]);
  const people = (list?.holders ?? []).filter((h) => !h.label && h.percent >= 0.01).map((h) => ({ address: h.address.toLowerCase(), percent: h.percent }));
  return { pair: bestPair(pairs, token.address), holders: list ? { count: list.count, top: people } : undefined };
}

/** The one message we keep updating. `photo` flips on once the logo is in it. */
interface Sent {
  chat: number;
  id: number;
  photo: boolean;
  noPhoto?: boolean;
}

/** The instant reply, before anything has been looked up. */
async function sayScanning(m: TgMessage): Promise<Sent | undefined> {
  const r = (await say(m, "🔎 <b>Scanning…</b>")) as { ok: boolean; result?: TgMessage };
  return r.ok && r.result ? { chat: m.chat.id, id: r.result.message_id, photo: false } : undefined;
}

const setText = (s: Sent, text: string) => tg("editMessageText", { chat_id: s.chat, message_id: s.id, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });

async function paint(s: Sent, c: CardInput, askedBy: number) {
  const base = { chat_id: s.chat, message_id: s.id, reply_markup: buttons(c.token, askedBy) };
  const text = card(c);
  if (s.photo) return tg("editMessageCaption", { ...base, caption: text, parse_mode: "HTML" });
  const raw = c.token.image;
  const img = raw?.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${raw.slice(7)}` : raw;
  if (!s.noPhoto && img && /^https:\/\//i.test(img)) {
    // Telegram downloads the picture itself, so our server never opens a link a launcher picked
    const r = await tg("editMessageMedia", { ...base, media: { type: "photo", media: img, caption: text, parse_mode: "HTML" } });
    if (r.ok) {
      s.photo = true;
      return r;
    }
    if (r.error_code === 429) return r;
    s.noPhoto = true;
  }
  return tg("editMessageText", { ...base, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
}

/** The finished card has to land, so wait out Telegram's rate limit if we hit it. */
async function paintFinal(s: Sent, c: CardInput, askedBy: number) {
  for (let i = 0; i < 3; i++) {
    const r = await paint(s, c, askedBy);
    if (r.error_code !== 429) return;
    await new Promise((done) => setTimeout(done, Math.min(r.parameters?.retry_after ?? 3, 15) * 1000));
  }
}

const TICK_MS = 10_000;

/** Show what we have now, keep the progress moving, then put the full scan on the same message. */
async function deliver(token: TokenInfo, s: Sent, by: number) {
  const q = await quick(token);
  const own = isOfficial(token.chain, token.address);
  const have = own ? undefined : cached(token.address);
  if (own || have) return paintFinal(s, { token, ...q, report: have, state: own ? "own" : "done" }, by);
  const joining = running.has(token.address);
  if (!joining && (running.size >= MAX_SCANS || !allow(`scan:${s.chat}`, 15, 3600_000))) return paintFinal(s, { token, ...q, state: "busy" }, by);

  const job = scan(token.address);
  let last = "";
  const tick = async () => {
    const c: CardInput = { token, ...q, state: "scanning", progress: progressOf(token.address) };
    const line = JSON.stringify(c.progress ?? "");
    if (line === last) return;
    last = line;
    await paint(s, c, by);
  };
  // one edit at a time, so a late progress update can never land on top of the result
  let painting = tick();
  const beat = setInterval(() => {
    painting = painting.then(tick);
  }, TICK_MS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const report = await Promise.race([job, new Promise<undefined>((r) => (timer = setTimeout(() => r(undefined), SCAN_MS)))]);
  clearTimeout(timer);
  clearInterval(beat);
  await painting;
  await paintFinal(s, { token, ...q, report, state: report ? "done" : "failed" }, by);
  if (report && !joining && String(s.chat) !== process.env.TELEGRAM_USER_ID?.trim()) await notifyOwner(tokenMessage(report));
}

async function findTicker(text: string): Promise<string | undefined> {
  if (isLive() && text.toUpperCase() === OFFICIAL.symbol) return OFFICIAL.address.toLowerCase();
  const found = await searchTokens(text).catch(() => undefined);
  return found?.find((t) => t.exact)?.address;
}

async function onMessage(m: TgMessage) {
  const text = m.text ?? m.caption;
  if (!text || !m.from || m.from.is_bot) return;
  const isPrivate = m.chat.type === "private";
  const ask = readMessage(text, isPrivate);
  if (!ask || !allow(`msg:${m.chat.id}`, 20, 60_000)) return;
  if (ask.kind === "help") return sendWelcome({ chat_id: m.chat.id, ...thread(m) });

  // asked directly: answer at once. In a group we first make sure it's a token, so wallets and random addresses get no reply
  let sent = ask.loud ? await sayScanning(m) : undefined;
  const fail = (why: string) => (sent ? setText(sent, why) : undefined);
  const address = ask.kind === "token" ? ask.address : await findTicker(ask.text);
  if (!address) return void (await fail("Couldn't find a Clanker v5 token with that ticker. Try the contract address."));
  if (isUnlisted(address)) return void (sent ? await setText(sent, UNLISTED_LINE) : await say(m, UNLISTED_LINE));
  const r = await resolveToken(address);
  if (!r.ok) return void (await fail(r.message.replace(/&/g, "&amp;").replace(/</g, "&lt;")));
  sent ??= await sayScanning(m);
  if (sent) await deliver(r.token, sent, m.from.id);
}

async function onButton(q: NonNullable<TgUpdate["callback_query"]>) {
  const m = q.message;
  const [what, arg] = (q.data ?? "").split(":");
  const answer = (text?: string) => tg("answerCallbackQuery", { callback_query_id: q.id, ...(text ? { text } : {}) });
  if (!m) return void (await answer());
  if (what === "x") {
    if (String(q.from.id) !== arg) return void (await answer("Only the person who asked can remove this"));
    await Promise.all([answer(), tg("deleteMessage", { chat_id: m.chat.id, message_id: m.message_id })]);
    return;
  }
  if (what !== "r" || !/^0x[0-9a-f]{40}$/.test(arg ?? "")) return void (await answer());
  if (!allow(`refresh:${m.chat.id}:${m.message_id}`, 1, 20_000)) return void (await answer("Just refreshed, give it a few seconds"));
  await answer("Refreshing…");
  if (isUnlisted(arg)) return;
  const r = await resolveToken(arg);
  if (!r.ok) return;
  // keep the ❌ with whoever asked first
  const markup = (m as { reply_markup?: { inline_keyboard?: { callback_data?: string }[][] } }).reply_markup;
  const by = Number(markup?.inline_keyboard?.flat().find((b) => b.callback_data?.startsWith("x:"))?.callback_data?.slice(2)) || q.from.id;
  const sent: Sent = { chat: m.chat.id, id: m.message_id, photo: Boolean(m.photo?.length) };
  await deliver(r.token, sent, by);
}

export async function handleUpdate(u: TgUpdate): Promise<void> {
  try {
    if (u.callback_query) await onButton(u.callback_query);
    else if (u.message) await onMessage(u.message);
  } catch (e) {
    console.error("telegram update failed", e instanceof Error ? e.message : "unknown");
  }
}
